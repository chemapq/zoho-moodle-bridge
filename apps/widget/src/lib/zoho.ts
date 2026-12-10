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

const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')
const CONEXION = import.meta.env.VITE_ZOHO_CONEXION || 'moodle_bridge'

export class ErrorApi extends Error {
  readonly estado: number
  constructor(mensaje: string, estado: number) {
    super(mensaje)
    this.estado = estado
  }
}

// El SDK también se carga fuera de Zoho: dentro, además, el widget va en un iframe.
const enZoho = () => typeof window.ZOHO?.embeddedApp?.init === 'function' && window.self !== window.top

const conLimite = <T,>(p: Promise<T>, ms: number, mensaje: string) =>
  Promise.race([p, new Promise<never>((_, rechazar) => setTimeout(() => rechazar(new Error(mensaje)), ms))])

export async function iniciar(): Promise<Contexto> {
  if (!enZoho()) {
    const p = new URLSearchParams(location.search)
    const modulo = p.get('modulo') === 'Leads' ? 'Leads' : 'Contacts'
    return { modulo, ids: (p.get('ids') ?? '').split(',').filter(Boolean), usuario: 'desarrollo', enZoho: false }
  }
  const Z = window.ZOHO
  const carga = new Promise<any>((resolve) => Z.embeddedApp.on('PageLoad', resolve))
  await Z.embeddedApp.init()
  const datos = await conLimite(carga, 10_000, 'Zoho no ha enviado los registros seleccionados. Ábrelo desde el botón «Matricular en Moodle».')
  const ids = ([] as unknown[]).concat(datos?.EntityId ?? []).map(String)
  const modulo: Modulo = datos?.Entity === 'Leads' ? 'Leads' : 'Contacts'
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
const SIN_RESPUESTA = `La API del puente (${API_URL || 'local'}) no responde. Si aún no está desplegada, es lo esperado.`

const mensajeDe = (e: unknown) =>
  e instanceof Error ? e.message : typeof e === 'string' ? e : (e as any)?.message ?? JSON.stringify(e)

export async function api<T>(metodo: 'GET' | 'POST', ruta: string, cuerpo?: unknown): Promise<T> {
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
        SIN_RESPUESTA,
      )
    } catch (e) {
      throw new ErrorApi(`La conexión «${CONEXION}» de Zoho falló: ${mensajeDe(e)}`, 0)
    }
    // Para la primera prueba en Zoho: la forma exacta de la respuesta de la conexión (F12 → Consola).
    console.info('[moodle-bridge]', metodo, ruta, r)
    if (typeof r?.code === 'string' && r.code !== 'SUCCESS')
      throw new ErrorApi(`La conexión «${CONEXION}» de Zoho respondió ${r.code}: ${r.message ?? mensajeDe(r.details)}`, 0)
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
    } catch {
      throw new ErrorApi(SIN_RESPUESTA, 0)
    }
    datos = await r.json().catch(() => null)
    if (!r.ok && !(datos as any)?.statusCode) throw new ErrorApi(r.status >= 500 ? SIN_RESPUESTA : `Error ${r.status}`, r.status)
  }
  // Errores de la API: { statusCode, message }
  const e = datos as { statusCode?: number; message?: string | string[] } | null
  if (e && typeof e === 'object' && typeof e.statusCode === 'number' && e.statusCode >= 400)
    throw new ErrorApi([e.message].flat().join('. ') || `Error ${e.statusCode}`, e.statusCode)
  if (typeof datos === 'string' && /^\s*</.test(datos))
    throw new ErrorApi(`${API_URL || 'La URL'} responde con una página web, no con la API del puente: aún no está desplegada ahí.`, 0)
  if (datos === null || datos === undefined || typeof datos === 'string')
    throw new ErrorApi(`Respuesta inesperada de la API: ${String(datos ?? 'vacía').slice(0, 200)}`, 0)
  return datos as T
}

export function cerrar(recargar: boolean) {
  if (!enZoho()) return
  if (recargar) window.ZOHO.CRM.UI.Popup.closeReload()
  else window.ZOHO.CRM.UI.Popup.close()
}
