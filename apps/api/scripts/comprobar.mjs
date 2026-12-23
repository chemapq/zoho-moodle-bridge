// Comprueba un despliegue de la API de principio a fin y dice en una línea qué falla.
//
//   npm run -s comprobar -w @zmb/api                      → la URL del widget (apps/widget/.env.production)
//   npm run -s comprobar -w @zmb/api -- http://localhost:3030
//   (-s evita que npm añada su propio error cuando la comprobación falla)
//
// La clave se toma de COMPROBAR_CLAVE o, si no, de la primera de API_KEYS en apps/api/.env.
// Tiene que ser la misma que la del servidor y la de la conexión moodle_bridge de Zoho.
// No muestra ningún secreto.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const leerEnv = (archivo) =>
  existsSync(archivo)
    ? Object.fromEntries(
        readFileSync(archivo, 'utf8')
          .split(/\r?\n/)
          .filter((l) => /^\s*[A-Z_]+\s*=/.test(l))
          .map((l) => {
            const i = l.indexOf('=')
            return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')]
          }),
      )
    : {}

const raiz = join(import.meta.dirname, '..')
const widget = leerEnv(join(raiz, '..', 'widget', '.env.production'))
const local = leerEnv(join(raiz, '.env'))

const url = (process.argv[2] || widget.VITE_API_URL || '').replace(/\/+$/, '')
const clave = process.env.COMPROBAR_CLAVE || (local.API_KEYS || '').split(',')[0].trim()
if (!url) fin('Indica la URL: npm run comprobar -w @zmb/api -- https://…')

let fallos = 0
const ok = (t) => console.log(`  ✔ ${t}`)
const mal = (t, pista) => {
  fallos++
  console.log(`  ✘ ${t}${pista ? `\n      → ${pista}` : ''}`)
}

async function pedir(ruta, conClave) {
  try {
    const r = await fetch(url + ruta, {
      headers: conClave ? { 'x-api-key': clave } : {},
      signal: AbortSignal.timeout(60_000),
      redirect: 'manual',
    })
    const tipo = r.headers.get('content-type') || ''
    const texto = await r.text()
    let json = null
    if (tipo.includes('json')) try { json = JSON.parse(texto) } catch {}
    return { estado: r.status, html: /html/i.test(tipo) || /^\s*</.test(texto), json, location: r.headers.get('location') }
  } catch (e) {
    return { red: e.cause?.code || e.name }
  }
}

console.log(`\nComprobando ${url}\n`)

// 1. ¿Llega y es la API?
const h = await pedir('/health')
if (h.red) fin(`No se puede conectar (${h.red}).`, 'El dominio no resuelve, el servidor está apagado o el certificado HTTPS no es válido.')
if (h.estado >= 300 && h.estado < 400) fin(`Redirige a ${h.location}.`, 'El proxy está redirigiendo (¿http→https o a un login?). La API tiene que responder directamente en la URL indicada (la raíz del dominio o la ruta del proxy, p. ej. /bridge).')
if (h.html) fin('Responde una página web, no la API.', 'La API no está desplegada en esta URL o el proxy no apunta a ella (en el servidor escucha en 127.0.0.1 y el PORT de su .env; en AWK-Dev, 3019).')
if (h.estado !== 200 || h.json?.ok !== true) fin(`/health responde HTTP ${h.estado}, se esperaba {"ok":true}.`, 'Mira los registros de la API (en AWK-Dev: ./deploy/deploy.sh logs).')
ok('La API está desplegada y responde (/health)')

// 2. Base de datos
const r = await pedir('/ready')
if (r.estado === 200) ok('La base de datos responde (/ready)')
else mal(`/ready responde HTTP ${r.estado ?? r.red}`, 'La API no llega a PostgreSQL: revisa DATABASE_URL y que las migraciones se hayan aplicado.')

// 3. La clave
const sin = await pedir('/api/estado', false)
if (sin.estado === 401) ok('Sin clave se rechaza la petición')
else if (sin.estado === 404) fin('/api/estado no existe.', 'El servidor tiene una versión antigua: hay que volver a desplegar desde main.')
else mal(`Sin clave responde HTTP ${sin.estado}: la API debería pedir la clave`)

if (!clave) fin('No tengo clave para seguir.', 'Pon API_KEYS en apps/api/.env o define COMPROBAR_CLAVE.')
const e = await pedir('/api/estado', true)
if (e.estado === 401) fin('La clave no es válida en el servidor.', 'API_KEYS del servidor tiene que incluir la misma clave que la conexión moodle_bridge de Zoho (y que usa este script).')
if (e.estado !== 200 || !e.json) fin(`/api/estado responde HTTP ${e.estado ?? e.red}.`, 'Mira los registros de la API (en AWK-Dev: ./deploy/deploy.sh logs).')
ok('La clave es válida')

// 4. Moodle, Zoho y cursos
const { moodle: m, zoho: z, cursos: c } = e.json
if (m.ok) {
  ok(`Moodle: ${m.sitio} (${m.url}), usuario ${m.usuario}, las 7 funciones están`)
  if (m.notas === false) console.log('    ! Falta gradereport_user_get_grade_items en el servicio: la nota final no llegará a Zoho (docs/MOODLE.md)')
  if (z.unidades && m.unidades === false) console.log('    ! Zoho espera la última unidad completada, pero faltan sus dos funciones en el servicio de Moodle (docs/MOODLE.md)')
} else mal(`Moodle (${m.url}): ${m.error}`, /token|accessexception/i.test(m.error) ? 'Revisa MOODLE_TOKEN y que el servicio externo tenga las funciones (docs/MOODLE.md).' : undefined)

if (z.ok) {
  ok(`Zoho: ${z.organizacion} · ${z.tipo || 'tipo desconocido'} (${z.api}) · módulo ${z.modulo ?? 'ninguno, solo notas'}`)
  if (!z.escribe) console.log('    ! ZOHO_ESCRIBIR=false: lee de Zoho pero no guarda las matrículas')
} else
  mal(
    `Zoho (${z.api}): ${z.error}`,
    /token|invalid|DOMAIN/i.test(z.error)
      ? 'El refresh token no vale para este entorno: tiene que ser del mismo Zoho (sandbox o producción) que ZOHO_API_URL.'
      : undefined,
  )

if (c.ok) ok(`Cursos: ${c.ofrecidos} ofrecidos (categorías: ${Array.isArray(c.categorias) ? c.categorias.join(', ') : c.categorias})`)
else mal(`Cursos: ${c.error}`)

console.log(fallos ? `\n✘ ${fallos} problema(s).\n` : '\n✔ Todo listo: ya se puede probar el botón en Zoho.\n')
process.exit(fallos ? 1 : 0)

function fin(texto, pista) {
  mal(texto, pista)
  console.log('\n✘ No se puede seguir comprobando.\n')
  process.exit(1)
}
