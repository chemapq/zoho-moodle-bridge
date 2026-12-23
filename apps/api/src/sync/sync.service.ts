import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Matricula } from '../generated/prisma/client.js';
import { MoodleClient, MoodleError, ultimaUnidad, type CursoDeUsuario, type SeccionMoodle } from '../moodle/moodle.client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { FichaPersona } from '../zoho/ficha-persona.js';
import { RegistroMatriculas, type DatosRegistro } from '../zoho/registro-matriculas.js';
import { ZohoClient } from '../zoho/zoho.client.js';

/**
 * Vuelta de Moodle a Zoho: progreso, finalización, último acceso y bajas de cada matrícula,
 * y los registros de Zoho que no se pudieron crear al matricular.
 */
@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);
  private enMarcha = false;
  private sinNotas = false;
  private sinProgreso = false;
  private conUnidades = false;
  private readonly secciones = new Map<number, SeccionMoodle[]>(); // por curso, en cada sincronización

  constructor(
    private readonly prisma: PrismaService,
    private readonly moodle: MoodleClient,
    private readonly zoho: ZohoClient,
    private readonly registro: RegistroMatriculas,
    private readonly ficha: FichaPersona,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async programado() {
    await this.sincronizar().catch((e: Error) => this.logger.error('Sincronización con Moodle fallida', { error: e.message }));
  }

  async sincronizar() {
    if (this.enMarcha) return { omitida: true };
    this.enMarcha = true;
    this.sinNotas = false;
    this.sinProgreso = false;
    this.secciones.clear();
    try {
      this.conUnidades = await this.ficha.conUnidades().catch((e: Error) => {
        this.logger.warn('No se pudieron leer los campos de Personas en Zoho: esta vez no se miran las unidades', { error: e.message });
        return false;
      });
      const activas = await this.prisma.matricula.findMany({
        where: { estado: { in: ['matriculado', 'baja'] }, moodleUserId: { not: null } },
      });
      const porUsuario = Map.groupBy(activas, (m) => m.moodleUserId!);
      let cambios = 0;
      let enZoho = 0;
      for (const [userId, ms] of porUsuario) {
        let cursos: CursoDeUsuario[];
        try {
          cursos = await this.moodle.cursosDeUsuario(userId);
        } catch (e) {
          if (e instanceof MoodleError && e.codigo === 'accessexception') {
            this.logger.warn('Falta core_enrol_get_users_courses en el servicio de Moodle: no hay progreso de vuelta');
            break;
          }
          throw e;
        }
        // null (no false): Moodle no deja ver la finalización de los alumnos. No da error, así que se avisa aquí.
        if (!this.sinProgreso && cursos.some((c) => c.completed === null)) {
          this.sinProgreso = true;
          this.logger.warn('Moodle no da el progreso ni la finalización: falta report/completion:view en el rol o el curso no tiene seguimiento (docs/MOODLE.md)');
        }
        const porCurso = new Map(cursos.map((c) => [c.id, c]));
        for (const m of ms) {
          const r = await this.actualizar(m, porCurso.get(m.cursoMoodleId));
          cambios += r.cambio ? 1 : 0;
          enZoho += r.zoho ? 1 : 0;
        }
      }
      const fichas = await this.ficha.pendientes();
      this.logger.log('Sincronización Moodle → Zoho', { matriculas: activas.length, cambios, enZoho, fichas });
      return { matriculas: activas.length, cambios, enZoho, fichas };
    } finally {
      this.enMarcha = false;
    }
  }

  /** Nota final de un curso terminado. Si no se puede leer, no se pierde la que hubiera. */
  private async nota(m: Matricula): Promise<number | null> {
    if (this.sinNotas) return m.nota;
    try {
      return (await this.moodle.notaFinal(m.moodleUserId!, m.cursoMoodleId)) ?? m.nota;
    } catch (e) {
      if (e instanceof MoodleError && e.codigo === 'accessexception') this.sinNotas = true; // no repetirlo con cada persona
      this.logger.warn('No se pudo leer la nota final en Moodle (docs/MOODLE.md)', { matricula: m.id, error: (e as Error).message });
      return m.nota;
    }
  }

  /** Última unidad completada, si Zoho la espera. Si no se puede leer o no hay ninguna, no se pierde la que hubiera. */
  private async unidad(m: Matricula, c: CursoDeUsuario | undefined): Promise<string | null> {
    if (!this.conUnidades || m.zohoModulo !== 'Contacts' || !c?.progress) return m.unidad;
    try {
      let secciones = this.secciones.get(m.cursoMoodleId);
      if (!secciones) this.secciones.set(m.cursoMoodleId, (secciones = await this.moodle.secciones(m.cursoMoodleId)));
      return ultimaUnidad(secciones, await this.moodle.actividades(m.moodleUserId!, m.cursoMoodleId)) ?? m.unidad;
    } catch (e) {
      if (e instanceof MoodleError && e.codigo === 'accessexception') this.conUnidades = false; // no repetirlo con cada persona
      this.logger.warn('No se pudieron leer las unidades en Moodle (docs/MOODLE.md)', { matricula: m.id, error: (e as Error).message });
      return m.unidad;
    }
  }

  private async actualizar(m: Matricula, c: CursoDeUsuario | undefined) {
    const nuevo = {
      estado: c ? ('matriculado' as const) : ('baja' as const),
      progreso: c?.progress ?? null,
      completado: c?.completed ?? false,
      ultimoAcceso: c?.lastaccess ? new Date(c.lastaccess * 1000) : null,
    };
    const cambio =
      nuevo.estado !== m.estado ||
      nuevo.progreso !== m.progreso ||
      nuevo.completado !== m.completado ||
      (nuevo.ultimoAcceso?.getTime() ?? null) !== (m.ultimoAcceso?.getTime() ?? null);
    // Fecha en que se ve terminado (como mucho, una hora después). Nota y fecha se conservan tras una baja.
    const finalizado = m.finalizado ?? (nuevo.completado ? new Date() : null);
    const nota = nuevo.completado ? await this.nota(m) : m.nota;
    const unidad = await this.unidad(m, c);
    if (cambio || nota !== m.nota || unidad !== m.unidad || finalizado !== m.finalizado)
      await this.prisma.matricula.update({ where: { id: m.id }, data: { ...nuevo, finalizado, nota, unidad, ficha: null } });

    // A Zoho si cambió algo o si aún no se reflejó (falló al matricular o se escribió con ZOHO_ESCRIBIR=false).
    if (!this.zoho.escribir || (!cambio && m.sincronizado)) return { cambio, zoho: false };
    const datos: DatosRegistro = {
      zohoModulo: m.zohoModulo,
      zohoId: m.zohoId,
      cursoMoodleId: m.cursoMoodleId,
      cursoNombre: (await this.prisma.curso.findUnique({ where: { moodleId: m.cursoMoodleId } }))?.nombre ?? `Curso ${m.cursoMoodleId}`,
      moodleUserId: m.moodleUserId!,
      email: m.email ?? '',
      rol: m.rol,
      usuarioCreado: m.usuarioCreado,
      ...nuevo,
      fecha: m.creada,
    };
    try {
      let zohoRegistroId = m.zohoRegistroId;
      // Sin registro aún (falló al crearlo): se crea. Con registro (p. ej. una baja que no llegó a Zoho): se actualiza.
      if (!m.sincronizado && !zohoRegistroId) zohoRegistroId = await this.registro.alta(datos);
      else if (zohoRegistroId) await this.registro.actualizar(zohoRegistroId, datos);
      await this.prisma.matricula.update({ where: { id: m.id }, data: { zohoRegistroId, sincronizado: new Date() } });
      return { cambio, zoho: true };
    } catch (e) {
      this.logger.warn('No se pudo actualizar Zoho', { matricula: m.id, error: (e as Error).message });
      return { cambio, zoho: false };
    }
  }
}
