import { Injectable, Logger, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Env } from '../config/env.js';
import { CursosService } from '../cursos/cursos.service.js';
import type { Matricula, RolMoodle } from '../generated/prisma/client.js';
import { MoodleClient, MoodleError } from '../moodle/moodle.client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { FichaPersona } from '../zoho/ficha-persona.js';
import { RegistroMatriculas, type DatosRegistro } from '../zoho/registro-matriculas.js';
import { ZohoClient, ZohoError, type RegistroZoho } from '../zoho/zoho.client.js';
import { conLimite } from './limite.js';
import type { Personas, Solicitud, SolicitudMatricula } from './matriculas.schemas.js';

const MAX_INTENTOS = 3;
const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const datosPersona = (r: RegistroZoho) => ({
  nombre: texto(r.Full_Name) || [texto(r.First_Name), texto(r.Last_Name)].filter(Boolean).join(' ') || null,
  email: texto(r.Email).toLowerCase() || null,
});

/** Error que no se arregla reintentando (falta el email, usuario suspendido…). */
class Rechazo extends Error {}

@Injectable()
export class MatriculasService implements OnApplicationBootstrap {
  private readonly logger = new Logger(MatriculasService.name);
  /** id en Moodle de cada rol. */
  private readonly roles: Record<RolMoodle, number>;
  private readonly authMoodle: string;
  private enMarcha: Promise<void> | null = null;
  private otraVuelta = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cursos: CursosService,
    private readonly moodle: MoodleClient,
    private readonly zoho: ZohoClient,
    private readonly registro: RegistroMatriculas,
    private readonly ficha: FichaPersona,
    config: ConfigService<Env, true>,
  ) {
    this.roles = {
      estudiante: config.get('MOODLE_ROL_ESTUDIANTE', { infer: true }),
      profesor: config.get('MOODLE_ROL_PROFESOR', { infer: true }),
    };
    this.authMoodle = config.get('MOODLE_AUTH', { infer: true });
  }

  /** Lo que quedó a medias si la app se paró vuelve a la cola. */
  async onApplicationBootstrap() {
    await this.prisma.matricula.updateMany({ where: { estado: 'en_curso' }, data: { estado: 'pendiente' } });
    this.despertar();
  }

  /** Nombre y email de las personas seleccionadas y sus casillas «Profesor» y «Alumno» (los Leads no las tienen). */
  async personas({ modulo, ids }: Personas) {
    const marcas = modulo === 'Contacts' ? ['Profesor', 'Alumno'] : [];
    const porId = new Map((await this.zoho.registros(modulo, ids, ['First_Name', 'Last_Name', 'Email', 'Full_Name', ...marcas])).map((r) => [String(r.id), r]));
    return ids.map((zohoId) => {
      const r = porId.get(zohoId);
      return { zohoId, ...(r ? datosPersona(r) : { nombre: null, email: null }), profesor: r?.Profesor === true, alumno: r?.Alumno === true };
    });
  }

  /** Crea el lote y deja cada persona en la cola. Responde enseguida; el trabajo sigue en segundo plano. */
  async solicitar(s: SolicitudMatricula) {
    const profesores = new Set(s.profesores);
    const curso = await this.cursos.obtener(s.cursoId);
    const lote = await this.prisma.lote.create({
      data: { cursoMoodleId: curso.moodleId, cursoNombre: curso.nombre, solicitante: s.solicitante ?? null },
    });
    let yaMatriculados = 0;
    let enCola = 0;
    for (const zohoId of s.ids) {
      const clave = { zohoModulo: s.modulo, zohoId, cursoMoodleId: curso.moodleId };
      const previa = await this.prisma.matricula.findUnique({ where: { zohoModulo_zohoId_cursoMoodleId: clave } });
      if (previa?.estado === 'matriculado') {
        yaMatriculados++;
        continue;
      }
      const rol: RolMoodle = profesores.has(zohoId) ? 'profesor' : 'estudiante';
      // Al suspender, Moodle conserva el rol, y volver a matricular con otro lo añade sin quitar el anterior:
      // un antiguo profesor seguiría siéndolo. El cambio de rol se hace a mano en Moodle.
      if (previa && previa.moodleUserId !== null && previa.rol !== rol) {
        await this.prisma.matricula.update({
          where: { id: previa.id },
          data: { estado: 'error', error: `Ya estuvo en este curso como ${previa.rol}: matricúlalo con ese rol o cámbialo en Moodle`, loteId: lote.id },
        });
        continue;
      }
      enCola++;
      // Nueva, o una que falló o se dio de baja: se vuelve a intentar.
      await this.prisma.matricula.upsert({
        where: { zohoModulo_zohoId_cursoMoodleId: clave },
        create: { ...clave, rol, loteId: lote.id },
        update: { rol, estado: 'pendiente', intentos: 0, error: null, loteId: lote.id },
      });
    }
    if (enCola === 0) await this.prisma.lote.update({ where: { id: lote.id }, data: { terminado: new Date() } });
    this.logger.log('Lote de matrículas', { lote: lote.id, curso: curso.moodleId, personas: s.ids.length, profesores: profesores.size, yaMatriculados });
    this.despertar();
    return { lote: lote.id, curso: { id: curso.moodleId, nombre: curso.nombre }, total: s.ids.length, yaMatriculados };
  }

  /**
   * Da de baja a una o varias personas de un curso: suspende su matrícula en Moodle (se conservan notas y
   * progreso; volver a matricular la reactiva) y lo refleja en Zoho. Solo afecta a matrículas hechas desde Zoho.
   * Responde al terminar: es una sola llamada a Moodle por rol.
   */
  async darDeBaja(s: Solicitud) {
    const curso = await this.cursos.obtener(s.cursoId);
    const filas = await this.prisma.matricula.findMany({ where: { zohoModulo: s.modulo, zohoId: { in: s.ids }, cursoMoodleId: curso.moodleId } });
    const porId = new Map(filas.map((m) => [m.zohoId, m]));
    const aSuspender = filas.filter((m) => m.estado === 'matriculado' && m.moodleUserId !== null);

    // Cada uno con su rol: Moodle asigna el rol que recibe también al suspender.
    for (const [rol, ms] of Map.groupBy(aSuspender, (m) => m.rol)) {
      await this.moodle.suspender([...new Set(ms.map((m) => m.moodleUserId!))], curso.moodleId, this.roles[rol]);
      await this.prisma.matricula.updateMany({ where: { id: { in: ms.map((m) => m.id) } }, data: { estado: 'baja', error: null, ficha: null } });
    }
    this.logger.log('Bajas en Moodle', { curso: curso.moodleId, personas: s.ids.length, suspendidas: aSuspender.length, solicitante: s.solicitante ?? null });

    // Reflejarlo en Zoho. Si falla, la baja ya está hecha: la sincronización lo vuelve a intentar.
    await conLimite(aSuspender, 4, async (m) => {
      if (!this.zoho.escribir) return;
      try {
        await this.registro.baja(m.zohoRegistroId, this.datosRegistro(m, curso.nombre, 'baja'));
        await this.prisma.matricula.update({ where: { id: m.id }, data: { sincronizado: new Date() } });
      } catch (e) {
        await this.prisma.matricula.update({ where: { id: m.id }, data: { sincronizado: null } });
        this.logger.warn('Baja hecha en Moodle, pero no se pudo reflejar en Zoho (se reintentará)', { matricula: m.id, error: (e as Error).message });
      }
      await this.ficha.actualizar(m.zohoModulo, m.zohoId);
    });

    const suspendidas = new Set(aSuspender.map((m) => m.zohoId));
    const quien = await this.quienEs(s.modulo, s.ids);
    const personas = s.ids.map((zohoId) => {
      const m = porId.get(zohoId);
      const motivo = suspendidas.has(zohoId)
        ? null
        : !m
          ? 'No se matriculó en este curso desde Zoho'
          : m.estado === 'baja'
            ? 'Ya estaba de baja'
            : m.estado === 'pendiente' || m.estado === 'en_curso'
              ? 'Su matrícula aún se está procesando: inténtalo en unos minutos'
              : 'No llegó a matricularse (la matrícula dio error)';
      const q = quien.get(zohoId);
      return { zohoId, nombre: q?.nombre ?? null, email: q?.email ?? null, baja: suspendidas.has(zohoId), motivo };
    });
    return { curso: { id: curso.moodleId, nombre: curso.nombre }, total: s.ids.length, bajas: suspendidas.size, personas };
  }

  /** Nombre y email para el resultado: de sus matrículas (de cualquier curso) o, si no hay, de su ficha en Zoho. */
  private async quienEs(modulo: string, ids: string[]) {
    const mapa = new Map<string, { nombre: string | null; email: string | null }>();
    for (const m of await this.prisma.matricula.findMany({ where: { zohoModulo: modulo, zohoId: { in: ids }, nombre: { not: null } } }))
      mapa.set(m.zohoId, { nombre: m.nombre, email: m.email });
    const faltan = ids.filter((id) => !mapa.has(id));
    if (faltan.length === 0) return mapa;
    try {
      for (const r of await this.zoho.registros(modulo, faltan, ['First_Name', 'Last_Name', 'Email', 'Full_Name'])) mapa.set(String(r.id), datosPersona(r));
    } catch (e) {
      this.logger.warn('No se pudieron leer los nombres en Zoho para el resultado de la baja', { error: (e as Error).message });
    }
    return mapa;
  }

  /** Lo que se cuenta a Zoho de una matrícula ya hecha. */
  private datosRegistro(m: Matricula, cursoNombre: string, estado: 'matriculado' | 'baja'): DatosRegistro {
    return {
      zohoModulo: m.zohoModulo,
      zohoId: m.zohoId,
      cursoMoodleId: m.cursoMoodleId,
      cursoNombre,
      moodleUserId: m.moodleUserId!,
      email: m.email ?? '',
      rol: m.rol,
      usuarioCreado: m.usuarioCreado,
      estado,
      progreso: m.progreso,
      completado: m.completado,
      ultimoAcceso: m.ultimoAcceso,
      fecha: m.creada,
    };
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
      rol: m.rol,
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
      await this.moodle.matricular(moodleUserId, m.cursoMoodleId, this.roles[m.rol]);

      const ahora = new Date();
      await this.prisma.matricula.update({
        where: { id: m.id },
        data: { estado: 'matriculado', error: null, email, nombre: nombreCompleto, moodleUserId, usuarioCreado: creado, ficha: null, intentos: { increment: 1 } },
      });
      this.logger.log('Matriculado en Moodle', { matricula: m.id, moodleUserId, curso: m.cursoMoodleId, rol: m.rol, creado });

      // Reflejarlo en Zoho. Si falla, la matrícula ya está hecha: la sincronización lo reintenta.
      try {
        // Vuelta tras una baja: se reactiva el mismo registro en vez de crear otro.
        if (m.zohoRegistroId) {
          await this.registro.actualizar(m.zohoRegistroId, this.datosRegistro({ ...m, moodleUserId, email }, curso.nombre, 'matriculado'));
          if (this.zoho.escribir) await this.prisma.matricula.update({ where: { id: m.id }, data: { sincronizado: ahora } });
        } else {
          const zohoRegistroId = await this.registro.alta({
            zohoModulo: m.zohoModulo,
            zohoId: m.zohoId,
            cursoMoodleId: m.cursoMoodleId,
            cursoNombre: curso.nombre,
            moodleUserId,
            email,
            rol: m.rol,
            usuarioCreado: creado,
            estado: 'matriculado',
            progreso: null,
            completado: false,
            ultimoAcceso: null,
            fecha: ahora,
          });
          if (this.zoho.escribir) await this.prisma.matricula.update({ where: { id: m.id }, data: { zohoRegistroId, sincronizado: ahora } });
        }
      } catch (e) {
        this.logger.warn('Matriculado, pero no se pudo reflejar en Zoho (se reintentará)', { matricula: m.id, error: (e as Error).message });
      }
      await this.ficha.actualizar(m.zohoModulo, m.zohoId);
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
