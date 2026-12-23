// Puente entre el widget y Zoho CRM.
// Dentro de Zoho: el SDK de widgets da el contexto (módulo e ids seleccionados) y las llamadas a la API
// pasan por una conexión de Zoho que añade la clave (x-api-key): la clave nunca llega al navegador.
// Fuera de Zoho (npm run dev): el contexto sale de la URL (?modulo=Contacts&ids=1,2) y /api va por el proxy de Vite.

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    ZOHO?: any
  }
}

export type Modulo = 'Contacts' | 'Leads'
export type Contexto = { modulo: Modulo; ids: string[]; usuario: string | null; enZoho: boolean }

// Servido por la API (alojamiento externo, …/widget/index.html): la API está justo encima, en la misma URL.
// Subido a Zoho como zip: la URL se fija al compilar (VITE_API_URL en .env.production).
const servidoPorLaApi = location.pathname.includes('/widget/')
const API_URL = (servidoPorLaApi ? location.href.slice(0, location.href.indexOf('/widget/')) : (import.meta.env.VITE_API_URL ?? '')).replace(/\/+$/, '')
const CONEXION = import.meta.env.VITE_ZOHO_CONEXION || 'moodle_bridge'

// Lo que ve quien usa Zoho. El detalle técnico va a la consola del navegador (F12), con la etiqueta [moodle-bridge].
export const AVISO = {
  sinServicio: 'El servicio de matrículas no está disponible en este momento. Inténtalo más tarde y, si sigue igual, avisa al equipo técnico.',
  configuracion: 'La conexión entre Zoho y Moodle no está bien configurada. Avisa al equipo técnico.',
  generico: 'No se ha podido completar la operación. Inténtalo de nuevo y, si sigue fallando, avisa al equipo técnico.',
}

// ediciones.html es el botón «Matricular automáticamente»: siempre por edición. Desde el menú de utilidades de la
// lista llegan las personas de la vista aunque no se seleccione a nadie, así que lo que mande Zoho no se tiene en cuenta.
const porEdicion = location.pathname.endsWith('/ediciones.html')

export class ErrorApi extends Error {
  readonly estado: number
  constructor(mensaje: string, estado: number, detalle?: unknown) {
    super(mensaje)
    this.estado = estado
    if (detalle !== undefined) console.warn('[moodle-bridge]', mensaje, detalle)
  }
}

// El SDK también se carga fuera de Zoho: dentro, además, el widget va en un iframe.
const enZoho = () => typeof window.ZOHO?.embeddedApp?.init === 'function' && window.self !== window.top

const conLimite = <T,>(p: Promise<T>, ms: number, mensaje: string) =>
  Promise.race([p, new Promise<never>((_, rechazar) => setTimeout(() => rechazar(new Error(mensaje)), ms))])

// Una sola vez por ventana: Zoho envía PageLoad una vez, así que una segunda llamada (StrictMode en desarrollo)
// esperaría un evento que ya pasó. Las siguientes reciben el mismo resultado.
let inicio: Promise<Contexto> | null = null
export function iniciar(): Promise<Contexto> {
  inicio ??= arrancar()
  return inicio
}

async function arrancar(): Promise<Contexto> {
  if (!enZoho()) {
    if (porEdicion) return { modulo: 'Contacts', ids: [], usuario: 'desarrollo', enZoho: false }
    const p = new URLSearchParams(location.search)
    const modulo = p.get('modulo') === 'Leads' ? 'Leads' : 'Contacts'
    return { modulo, ids: (p.get('ids') ?? '').split(',').filter(Boolean), usuario: 'desarrollo', enZoho: false }
  }
  const Z = window.ZOHO
  const carga = new Promise<any>((resolve) => Z.embeddedApp.on('PageLoad', resolve))
  await Z.embeddedApp.init()
  const datos = await conLimite(carga, 10_000, 'Zoho no ha enviado los registros seleccionados. Ábrelo desde el botón «Matricular en Moodle».')
  const ids = porEdicion ? [] : ([] as unknown[]).concat(datos?.EntityId ?? []).map(String)
  const modulo: Modulo = !porEdicion && datos?.Entity === 'Leads' ? 'Leads' : 'Contacts'
  // La ventana emergente de Zoho es pequeña por defecto: se agranda para la lista de cursos.
  try {
    await Z.CRM.UI.Resize({ width: '860', height: '640' })
  } catch {
    /* si Zoho no deja cambiar el tamaño, se queda el suyo */
  }
  let usuario: string | null = null
  try {
    const u = await Z.CRM.CONFIG.getCurrentUser()
    usuario = u?.users?.[0]?.email ?? u?.users?.[0]?.full_name ?? null
  } catch {
    /* sin permiso para leer el usuario: no es imprescindible */
  }
  return { modulo, ids, usuario, enZoho: true }
}

function leerRespuesta(r: any): unknown {
  // CONNECTION.invoke devuelve el cuerpo en details.statusMessage (texto u objeto).
  const cuerpo = r?.details?.statusMessage ?? r?.details ?? r
  if (typeof cuerpo !== 'string') return cuerpo
  try {
    return JSON.parse(cuerpo)
  } catch {
    return cuerpo
  }
}

const TIEMPO_API = 30_000

const mensajeDe = (e: unknown) =>
  e instanceof Error ? e.message : typeof e === 'string' ? e : (e as any)?.message ?? JSON.stringify(e)

export async function api<T>(metodo: 'GET' | 'POST', ruta: string, cuerpo?: unknown): Promise<T> {
  const destino = `${metodo} ${API_URL}${ruta}`
  let datos: unknown
  if (enZoho()) {
    let r: any
    try {
      r = await conLimite(
        window.ZOHO.CRM.CONNECTION.invoke(CONEXION, {
          url: `${API_URL}${ruta}`,
          method: metodo,
          param_type: cuerpo ? 2 : 1,
          parameters: cuerpo ?? {},
          headers: { 'Content-Type': 'application/json' },
        }),
        TIEMPO_API,
        `sin respuesta en ${TIEMPO_API / 1000} s`,
      )
    } catch (e) {
      throw new ErrorApi(AVISO.sinServicio, 0, { destino, conexion: CONEXION, error: mensajeDe(e) })
    }
    console.info('[moodle-bridge]', destino, r)
    // La conexión de Zoho falló (sin conectar, clave mal…): es configuración, no del usuario.
    if (typeof r?.code === 'string' && r.code !== 'SUCCESS') throw new ErrorApi(AVISO.configuracion, 0, { destino, conexion: CONEXION, respuesta: r })
    datos = leerRespuesta(r)
  } else {
    let r: Response
    try {
      r = await fetch(ruta, {
        method: metodo,
        headers: cuerpo ? { 'Content-Type': 'application/json' } : {},
        body: cuerpo ? JSON.stringify(cuerpo) : undefined,
        signal: AbortSignal.timeout(TIEMPO_API),
      })
    } catch (e) {
      throw new ErrorApi(AVISO.sinServicio, 0, { destino, error: mensajeDe(e) })
    }
    datos = await r.json().catch(() => null)
    if (!r.ok && !(datos as any)?.statusCode) throw new ErrorApi(AVISO.sinServicio, r.status, { destino, estado: r.status })
  }
  // Errores de la API: { statusCode, message }
  const e = datos as { statusCode?: number; message?: string | string[] } | null
  if (e && typeof e === 'object' && typeof e.statusCode === 'number' && e.statusCode >= 400) {
    const detalle = { destino, respuesta: e }
    if (e.statusCode === 401) throw new ErrorApi(AVISO.configuracion, 401, detalle)
    // 404 y 409 los redacta la API para el usuario (p. ej. «El curso 12 no existe en Moodle…»).
    if (e.statusCode === 404 || e.statusCode === 409) throw new ErrorApi([e.message].flat().join('. ') || AVISO.generico, e.statusCode, detalle)
    throw new ErrorApi(e.statusCode >= 500 ? AVISO.sinServicio : AVISO.generico, e.statusCode, detalle)
  }
  // Una página web en lugar de la API (dominio sin desplegar, proxy…) o algo que no es JSON.
  if (datos === null || datos === undefined || typeof datos === 'string')
    throw new ErrorApi(AVISO.sinServicio, 0, { destino, respuesta: String(datos ?? 'vacía').slice(0, 300) })
  return datos as T
}

export function cerrar(recargar: boolean) {
  if (!enZoho()) return
  if (recargar) window.ZOHO.CRM.UI.Popup.closeReload()
  else window.ZOHO.CRM.UI.Popup.close()
}

/** Abre la ficha de una Persona en otra pestaña de Zoho. Fuera de Zoho no hace nada. */
export function abrirFicha(zohoId: string) {
  if (enZoho()) void window.ZOHO.CRM.UI.Record.open({ Entity: 'Contacts', RecordID: zohoId, Target: '_blank' })
}
