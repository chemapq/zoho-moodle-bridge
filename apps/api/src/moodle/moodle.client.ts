import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

/** Error devuelto por Moodle. `reintentable`: fallo de red o del servidor, no de los datos. */
export class MoodleError extends Error {
  constructor(
    message: string,
    readonly codigo: string,
    readonly reintentable = false,
  ) {
    super(message);
  }
}

export type CursoMoodle = {
  id: number;
  fullname: string;
  shortname: string;
  categoryid: number;
  categoryname?: string;
  visible: number;
  startdate: number;
  enddate: number;
};

export type CategoriaMoodle = { id: number; name: string; parent: number; path: string };
export type UsuarioMoodle = { id: number; username: string; email?: string; firstname: string; lastname: string; suspended?: boolean };
export type SeccionMoodle = { section: number; name: string; visible?: number; modules: { id: number }[] };
export type ActividadCompletada = { cmid: number; state: number };
export type CursoDeUsuario = { id: number; progress?: number | null; completed?: boolean | null; lastaccess?: number | null };

/** Convierte objetos y listas a la notación de Moodle: users[0][email]=… */
export function aplanar(prefijo: string, valor: unknown, salida: URLSearchParams) {
  if (valor === undefined || valor === null) return;
  if (Array.isArray(valor)) valor.forEach((v, i) => aplanar(`${prefijo}[${i}]`, v, salida));
  else if (typeof valor === 'object')
    for (const [k, v] of Object.entries(valor)) aplanar(prefijo ? `${prefijo}[${k}]` : k, v, salida);
  else salida.append(prefijo, typeof valor === 'boolean' ? (valor ? '1' : '0') : String(valor as string | number | bigint));
}

/**
 * Nombre de usuario de Moodle a partir del email: Moodle solo admite minúsculas, números y . _ - @
 * (el + de los alias, por ejemplo, no). Lo demás se cambia por un guion.
 */
export function usuarioMoodle(email: string) {
  return email.trim().toLowerCase().replace(/[^a-z0-9._@-]/g, '-');
}

/**
 * Última unidad completada: el tema más avanzado del curso con todas sus actividades con seguimiento completadas.
 * No cuentan la sección general (0), los temas ocultos ni los que no tienen actividades con seguimiento.
 */
export function ultimaUnidad(secciones: SeccionMoodle[], actividades: ActividadCompletada[]): string | null {
  const estado = new Map(actividades.map((a) => [a.cmid, a.state]));
  const completa = (s: SeccionMoodle) => {
    const estados = s.modules.map((m) => estado.get(m.id)).filter((e) => e !== undefined);
    return estados.length > 0 && estados.every((e) => e === 1 || e === 2); // 1 completada, 2 aprobada, 3 suspendida
  };
  const hechas = secciones.filter((s) => s.section > 0 && s.visible !== 0 && completa(s)).sort((a, b) => b.section - a.section);
  return hechas[0]?.name.trim() || null;
}

/** Cliente de los servicios web REST de Moodle (usuario técnico con token). */
@Injectable()
export class MoodleClient {
  private readonly logger = new Logger(MoodleClient.name);
  private readonly url: string;
  private readonly token: string;
  /** Solo tests: sustituye fetch. */
  fetchImpl: typeof fetch = (...a) => fetch(...a);

  constructor(config: ConfigService<Env, true>) {
    this.url = `${config.get('MOODLE_URL', { infer: true })}/webservice/rest/server.php`;
    this.token = config.get('MOODLE_TOKEN', { infer: true });
  }

  async call<T>(funcion: string, params: Record<string, unknown> = {}): Promise<T> {
    const body = new URLSearchParams({ wstoken: this.token, wsfunction: funcion, moodlewsrestformat: 'json' });
    aplanar('', params, body);
    let r: Response;
    try {
      r = await this.fetchImpl(this.url, { method: 'POST', body, signal: AbortSignal.timeout(30_000) });
    } catch (e) {
      throw new MoodleError(`${funcion}: Moodle no responde (${(e as Error).name})`, 'red', true);
    }
    if (!r.ok) throw new MoodleError(`${funcion}: HTTP ${r.status}`, `http_${r.status}`, r.status >= 500 || r.status === 429);
    const texto = await r.text();
    const datos = texto && texto !== 'null' ? (JSON.parse(texto) as unknown) : null;
    // Moodle devuelve los errores con HTTP 200 y {exception, errorcode, message}.
    if (datos && typeof datos === 'object' && 'exception' in datos) {
      const e = datos as { errorcode?: string; message?: string };
      const codigo = e.errorcode ?? 'desconocido';
      let msg = `${funcion}: ${e.message ?? codigo}`;
      if (codigo === 'accessexception' || codigo === 'invalidtoken')
        msg += ' (revisa en Moodle que la función esté en el servicio externo y que el token sea válido)';
      if (codigo === 'wsusercannotassign') msg += ' (el usuario técnico no puede asignar ese rol: docs/MOODLE.md)';
      throw new MoodleError(msg, codigo);
    }
    return datos as T;
  }

  /** Funciones que tiene que tener el servicio externo de Moodle (docs/MOODLE.md). */
  static readonly FUNCIONES = [
    'core_webservice_get_site_info',
    'core_course_get_courses_by_field',
    'core_course_get_categories',
    'core_user_get_users_by_field',
    'core_user_create_users',
    'enrol_manual_enrol_users',
    'core_enrol_get_users_courses',
  ] as const;

  /** Opcional: sin ella todo funciona, pero la nota final no llega a Zoho. */
  static readonly FUNCION_NOTAS = 'gradereport_user_get_grade_items';

  /** Opcionales: solo hacen falta si «Última unidad completada» es un campo de texto en Zoho (docs/ZOHO.md). */
  static readonly FUNCIONES_UNIDADES = ['core_course_get_contents', 'core_completion_get_activities_completion_status'] as const;

  async infoSitio() {
    return this.call<{ sitename: string; release: string; username: string; functions: { name: string }[] }>(
      'core_webservice_get_site_info',
    );
  }

  async cursos(): Promise<CursoMoodle[]> {
    const r = await this.call<{ courses: CursoMoodle[] }>('core_course_get_courses_by_field');
    return (r?.courses ?? []).filter((c) => c.id !== 1); // el 1 es la portada del sitio
  }

  async curso(id: number): Promise<CursoMoodle | null> {
    const r = await this.call<{ courses: CursoMoodle[] }>('core_course_get_courses_by_field', { field: 'id', value: id });
    return r?.courses?.[0] ?? null;
  }

  async categorias(): Promise<CategoriaMoodle[]> {
    return (await this.call<CategoriaMoodle[]>('core_course_get_categories')) ?? [];
  }

  /**
   * Busca por email y, si no aparece, por nombre de usuario (el que esta app deriva del email).
   * Varias cuentas con el mismo email: error, porque no se puede saber cuál es.
   */
  async buscarUsuario(email: string): Promise<UsuarioMoodle | null> {
    for (const [field, valor] of [['email', email], ['username', usuarioMoodle(email)]] as const) {
      const usuarios = (await this.call<UsuarioMoodle[]>('core_user_get_users_by_field', { field, values: [valor] })) ?? [];
      if (usuarios.length > 1)
        throw new MoodleError(`Hay ${usuarios.length} usuarios de Moodle con el email ${email}: hay que unificarlos a mano`, 'email_duplicado');
      if (usuarios.length === 1) return usuarios[0];
    }
    return null;
  }

  /** Crea el usuario; Moodle genera la contraseña y se la envía por email. */
  async crearUsuario(u: { email: string; nombre: string; apellidos: string; auth: string }): Promise<number> {
    const r = await this.call<{ id: number }[]>('core_user_create_users', {
      users: [{ username: usuarioMoodle(u.email), email: u.email, firstname: u.nombre, lastname: u.apellidos, auth: u.auth, createpassword: 1 }],
    });
    this.logger.log('Usuario creado en Moodle', { moodleUserId: r[0].id });
    return r[0].id;
  }

  /** Matrícula manual. Repetirla no duplica: Moodle solo actualiza la existente. */
  async matricular(userId: number, cursoId: number, rolId: number) {
    await this.call('enrol_manual_enrol_users', { enrolments: [{ roleid: rolId, userid: userId, courseid: cursoId }] });
  }

  /**
   * Suspende matrículas manuales en un curso, en una sola llamada. Moodle conserva notas, progreso y grupos;
   * al volver a matricular (`matricular`, sin `suspend`) se reactiva la misma matrícula.
   */
  async suspender(usuarios: number[], cursoId: number, rolId: number) {
    if (usuarios.length === 0) return;
    await this.call('enrol_manual_enrol_users', {
      enrolments: usuarios.map((userid) => ({ roleid: rolId, userid, courseid: cursoId, suspend: 1 })),
    });
  }

  /** Cursos del usuario con progreso, finalización y último acceso (solo matrículas activas: las suspendidas no salen). */
  async cursosDeUsuario(userId: number): Promise<CursoDeUsuario[]> {
    return (await this.call<CursoDeUsuario[]>('core_enrol_get_users_courses', { userid: userId, returnusercount: 0 })) ?? [];
  }

  /** Temas de un curso con sus actividades. */
  async secciones(cursoId: number): Promise<SeccionMoodle[]> {
    return (await this.call<SeccionMoodle[]>('core_course_get_contents', { courseid: cursoId })) ?? [];
  }

  /** Actividades con seguimiento de un curso y cómo las lleva el alumno. */
  async actividades(userId: number, cursoId: number): Promise<ActividadCompletada[]> {
    const r = await this.call<{ statuses?: ActividadCompletada[] }>('core_completion_get_activities_completion_status', { courseid: cursoId, userid: userId });
    return r?.statuses ?? [];
  }

  /** Nota total del curso, en la escala que tenga en Moodle; null si aún no hay. */
  async notaFinal(userId: number, cursoId: number): Promise<number | null> {
    type Notas = { usergrades?: { gradeitems?: { itemtype: string; graderaw?: number | null }[] }[] };
    const r = await this.call<Notas>(MoodleClient.FUNCION_NOTAS, { courseid: cursoId, userid: userId });
    return r?.usergrades?.[0]?.gradeitems?.find((g) => g.itemtype === 'course')?.graderaw ?? null;
  }
}
