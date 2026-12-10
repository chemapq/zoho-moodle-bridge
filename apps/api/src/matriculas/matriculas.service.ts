import { Injectable, Logger, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Env } from '../config/env.js';
import { CursosService } from '../cursos/cursos.service.js';
import type { Matricula } from '../generated/prisma/client.js';
import { MoodleClient, MoodleError } from '../moodle/moodle.client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RegistroMatriculas } from '../zoho/registro-matriculas.js';
import { ZohoClient, ZohoError, type RegistroZoho } from '../zoho/zoho.client.js';
import { conLimite } from './limite.js';
import type { Solicitud } from './matriculas.schemas.js';

const MAX_INTENTOS = 3;
const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Error que no se arregla reintentando (falta el email, usuario suspendido…). */
class Rechazo extends Error {}

@Injectable()
export class MatriculasService implements OnApplicationBootstrap {
  private readonly logger = new Logger(MatriculasService.name);
  private readonly rolEstudiante: number;
  private readonly authMoodle: string;
  private enMarcha: Promise<void> | null = null;
  private otraVuelta = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cursos: CursosService,
    private readonly moodle: MoodleClient,
    private readonly zoho: ZohoClient,
    private readonly registro: RegistroMatriculas,
    config: ConfigService<Env, true>,
  ) {
    this.rolEstudiante = config.get('MOODLE_ROL_ESTUDIANTE', { infer: true });
    this.authMoodle = config.get('MOODLE_AUTH', { infer: true });
  }

  /** Lo que quedó a medias si la app se paró vuelve a la cola. */
  async onApplicationBootstrap() {
    await this.prisma.matricula.updateMany({ where: { estado: 'en_curso' }, data: { estado: 'pendiente' } });
    this.despertar();
  }

  /** Crea el lote y deja cada persona en la cola. Responde enseguida; el trabajo sigue en segundo plano. */
  async solicitar(s: Solicitud) {
    const curso = await this.cursos.obtener(s.cursoId);
    const lote = await this.prisma.lote.create({
      data: { cursoMoodleId: curso.moodleId, cursoNombre: curso.nombre, solicitante: s.solicitante ?? null },
    });
    let yaMatriculados = 0;
    for (const zohoId of s.ids) {
      const clave = { zohoModulo: s.modulo, zohoId, cursoMoodleId: curso.moodleId };
      const previa = await this.prisma.matricula.findUnique({ where: { zohoModulo_zohoId_cursoMoodleId: clave } });
      if (previa?.estado === 'matriculado') {
        yaMatriculados++;
        continue;
      }
      // Nueva, o una que falló o se dio de baja: se vuelve a intentar.
      await this.prisma.matricula.upsert({
        where: { zohoModulo_zohoId_cursoMoodleId: clave },
        create: { ...clave, loteId: lote.id },
        update: { estado: 'pendiente', intentos: 0, error: null, loteId: lote.id },
      });
    }
    if (yaMatriculados === s.ids.length) await this.prisma.lote.update({ where: { id: lote.id }, data: { terminado: new Date() } });
    this.logger.log('Lote de matrículas', { lote: lote.id, curso: curso.moodleId, personas: s.ids.length, yaMatriculados });
    this.despertar();
    return { lote: lote.id, curso: { id: curso.moodleId, nombre: curso.nombre }, total: s.ids.length, yaMatriculados };
  }

  async lote(id: string) {
    const lote = await this.prisma.lote.findUnique({ where: { id }, include: { matriculas: { orderBy: { creada: 'asc' } } } });
    if (!lote) throw new NotFoundException('Lote no encontrado');
    const cuenta = (e: string) => lote.matriculas.filter((m) => m.estado === e).length;
    return {
      lote: lote.id,
      curso: { id: lote.cursoMoodleId, nombre: lote.cursoNombre },
      creado: lote.creado,
      terminado: lote.terminado,
      resumen: {
        pendientes: cuenta('pendiente') + cuenta('en_curso'),
        matriculados: cuenta('matriculado'),
        errores: cuenta('error'),
      },
      personas: lote.matriculas.map((m) => this.vista(m)),
    };
  }

  /** Matrículas de una persona (para la ficha en Zoho). */
  async dePersona(modulo: string, zohoId: string) {
    const filas = await this.prisma.matricula.findMany({ where: { zohoModulo: modulo, zohoId }, orderBy: { creada: 'desc' } });
    const nombres = new Map(
      (await this.prisma.curso.findMany({ where: { moodleId: { in: filas.map((m) => m.cursoMoodleId) } } })).map((c) => [c.moodleId, c.nombre]),
    );
    return filas.map((m) => ({ ...this.vista(m), curso: { id: m.cursoMoodleId, nombre: nombres.get(m.cursoMoodleId) ?? null } }));
  }

  private vista(m: Matricula) {
    return {
      zohoId: m.zohoId,
      nombre: m.nombre,
      email: m.email,
      estado: m.estado,
      error: m.error,
      usuarioCreado: m.usuarioCreado,
      moodleUserId: m.moodleUserId,
      progreso: m.progreso,
      completado: m.completado,
      ultimoAcceso: m.ultimoAcceso,
    };
  }

  // ---------------- Cola ----------------

  /** Lanza el procesado si no está ya en marcha; si lo está, le pide otra vuelta al terminar. */
  despertar() {
    if (this.enMarcha) {
      this.otraVuelta = true;
      return;
    }
    this.enMarcha = (async () => {
      do {
        this.otraVuelta = false;
        await this.procesarPendientes();
      } while (this.otraVuelta);
    })()
      .catch((e: Error) => this.logger.error('La cola de matrículas se detuvo', { error: e.message }))
      .finally(() => (this.enMarcha = null));
  }

  /** Red de seguridad: reintentos y lo que llegue mientras la cola dormía. */
  @Cron(CronExpression.EVERY_MINUTE)
  programado() {
    this.despertar();
  }

  /** Solo tests: espera a que la cola termine. */
  async esperar() {
    while (this.enMarcha) await this.enMarcha;
  }

  private async procesarPendientes() {
    const vistos = new Set<string>(); // un reintento espera a la siguiente vuelta del cron
    for (;;) {
      const pendientes = await this.prisma.matricula.findMany({
        where: { estado: 'pendiente', id: { notIn: [...vistos] } },
        orderBy: { creada: 'asc' },
        take: 25,
      });
      if (pendientes.length === 0) return;
      pendientes.forEach((m) => vistos.add(m.id));
      await this.prisma.matricula.updateMany({ where: { id: { in: pendientes.map((m) => m.id) }, estado: 'pendiente' }, data: { estado: 'en_curso' } });

      let registros = new Map<string, RegistroZoho>();
      try {
        registros = await this.leerZoho(pendientes);
      } catch (e) {
        // Sin Zoho no se puede seguir con este grupo: vuelven a la cola.
        await Promise.all(pendientes.map((m) => this.fallo(m, e)));
        continue;
      }
      await conLimite(pendientes, 4, (m) => this.procesar(m, registros.get(`${m.zohoModulo}:${m.zohoId}`)));
      await this.cerrarLotes(pendientes);
    }
  }

  private async leerZoho(ms: Matricula[]) {
    const mapa = new Map<string, RegistroZoho>();
    for (const modulo of new Set(ms.map((m) => m.zohoModulo))) {
      const ids = ms.filter((m) => m.zohoModulo === modulo).map((m) => m.zohoId);
      for (const r of await this.zoho.registros(modulo, ids, ['First_Name', 'Last_Name', 'Email', 'Full_Name']))
        mapa.set(`${modulo}:${r.id}`, r);
    }
    return mapa;
  }

  private async procesar(m: Matricula, r: RegistroZoho | undefined) {
    try {
      if (!r) throw new Rechazo(`No existe el registro ${m.zohoId} en ${m.zohoModulo} de Zoho`);
      const email = texto(r.Email).toLowerCase();
      const nombre = texto(r.First_Name);
      const apellidos = texto(r.Last_Name);
      const nombreCompleto = [nombre, apellidos].filter(Boolean).join(' ') || null;
      // Quién es, aunque luego falle: así el resultado del lote dice de quién es cada error.
      await this.prisma.matricula.update({ where: { id: m.id }, data: { email: email || null, nombre: nombreCompleto } });
      if (!email) throw new Rechazo('La ficha no tiene email: Moodle lo necesita para crear el usuario');
      if (!EMAIL.test(email)) throw new Rechazo(`El email «${email}» no es válido`);

      const curso = await this.cursos.obtener(m.cursoMoodleId);
      let usuario = await this.moodle.buscarUsuario(email);
      if (usuario?.suspended) throw new Rechazo(`El usuario de Moodle ${usuario.id} está suspendido`);
      const creado = !usuario;
      const moodleUserId = usuario?.id ?? (await this.moodle.crearUsuario({ email, nombre: nombre || '-', apellidos: apellidos || '-', auth: this.authMoodle }));
      await this.moodle.matricular(moodleUserId, m.cursoMoodleId, this.rolEstudiante);

      const ahora = new Date();
      await this.prisma.matricula.update({
        where: { id: m.id },
        data: { estado: 'matriculado', error: null, email, nombre: nombreCompleto, moodleUserId, usuarioCreado: creado, intentos: { increment: 1 } },
      });
      this.logger.log('Matriculado en Moodle', { matricula: m.id, moodleUserId, curso: m.cursoMoodleId, creado });

      // Reflejarlo en Zoho. Si falla, la matrícula ya está hecha: la sincronización lo reintenta.
      try {
        const zohoRegistroId = await this.registro.alta({
          zohoModulo: m.zohoModulo,
          zohoId: m.zohoId,
          cursoMoodleId: m.cursoMoodleId,
          cursoNombre: curso.nombre,
          moodleUserId,
          email,
          usuarioCreado: creado,
          estado: 'matriculado',
          progreso: null,
          completado: false,
          ultimoAcceso: null,
          fecha: ahora,
        });
        if (this.zoho.escribir) await this.prisma.matricula.update({ where: { id: m.id }, data: { zohoRegistroId, sincronizado: ahora } });
      } catch (e) {
        this.logger.warn('Matriculado, pero no se pudo reflejar en Zoho (se reintentará)', { matricula: m.id, error: (e as Error).message });
      }
    } catch (e) {
      await this.fallo(m, e);
    }
  }

  private async fallo(m: Matricula, e: unknown) {
    const reintentable = (e instanceof MoodleError || e instanceof ZohoError) && e.reintentable;
    const intentos = m.intentos + 1;
    const definitivo = !reintentable || intentos >= MAX_INTENTOS;
    const mensaje = e instanceof Error ? e.message : String(e);
    if (!(e instanceof Rechazo) && !(e instanceof MoodleError) && !(e instanceof ZohoError)) this.logger.error('Error inesperado al matricular', { matricula: m.id, error: mensaje });
    await this.prisma.matricula.update({
      where: { id: m.id },
      data: { estado: definitivo ? 'error' : 'pendiente', error: mensaje.slice(0, 500), intentos },
    });
  }

  private async cerrarLotes(ms: Matricula[]) {
    for (const loteId of new Set(ms.map((m) => m.loteId).filter((x): x is string => !!x))) {
      const abiertas = await this.prisma.matricula.count({ where: { loteId, estado: { in: ['pendiente', 'en_curso'] } } });
      if (abiertas === 0) await this.prisma.lote.updateMany({ where: { id: loteId, terminado: null }, data: { terminado: new Date() } });
    }
  }
}
