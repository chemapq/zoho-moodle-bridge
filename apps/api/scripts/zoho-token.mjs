// Cambia el código de 10 minutos de la API Console de Zoho (Self Client → Generate Code)
// por el refresh token permanente y lo guarda en apps/api/.env. No muestra ningún secreto.
//
//   npm run zoho:token -w @zmb/api            → pide el código por teclado
//
// El token queda atado al entorno elegido al generar el código (producción o sandbox):
// el script guarda también ZOHO_API_URL con el dominio que devuelve Zoho.
// Si ya había un token, se conserva comentado para poder volver a él.
// Antes: ZOHO_CLIENT_ID y ZOHO_CLIENT_SECRET rellenos en .env (los del Self Client que genera el código).
// Scope del código: ZohoCRM.modules.ALL,ZohoCRM.settings.ALL,ZohoCRM.users.READ,ZohoCRM.org.READ

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'

const ARCHIVO = join(import.meta.dirname, '..', '.env')
if (!existsSync(ARCHIVO)) salir(`No encuentro ${ARCHIVO}. Copia .env.example como .env.`)

const texto = readFileSync(ARCHIVO, 'utf8')
const env = Object.fromEntries(
  texto
    .split(/\r?\n/)
    .filter((l) => /^\s*[A-Z_]+\s*=/.test(l))
    .map((l) => {
      const i = l.indexOf('=')
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')]
    }),
)

if (!env.ZOHO_CLIENT_ID || !env.ZOHO_CLIENT_SECRET)
  salir('Rellena primero ZOHO_CLIENT_ID y ZOHO_CLIENT_SECRET en apps/api/.env (API Console → Self Client → Client Secret).')
const accounts = (env.ZOHO_ACCOUNTS_URL || 'https://accounts.zoho.eu').replace(/\/+$/, '')

const rl = createInterface({ input: process.stdin, output: process.stdout })
const codigo = (await rl.question('Pega el código de la API Console (caduca en 10 minutos): ')).trim()
rl.close()
if (!codigo) salir('No has pegado ningún código.')

const r = await fetch(`${accounts}/oauth/v2/token`, {
  method: 'POST',
  body: new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: env.ZOHO_CLIENT_ID,
    client_secret: env.ZOHO_CLIENT_SECRET,
    code: codigo,
  }),
})
const j = await r.json().catch(() => ({}))

if (!j.refresh_token) {
  const pistas = {
    invalid_code: 'El código ha caducado o ya se usó. Genera otro y ejecuta el script enseguida.',
    invalid_client: 'El Client ID no es de esta región o no es del Self Client que generó el código.',
    invalid_client_secret: 'El Client Secret no coincide con el Client ID.',
  }
  salir(`Zoho no ha devuelto refresh token: ${j.error ?? `HTTP ${r.status}`}. ${pistas[j.error] ?? ''}`)
}

const entorno = /sandbox/.test(j.api_domain ?? '') ? 'sandbox' : /developer/.test(j.api_domain ?? '') ? 'developer' : 'producción'
let nuevo = texto
// Conserva el token anterior comentado, con su dominio.
if (env.ZOHO_REFRESH_TOKEN && env.ZOHO_REFRESH_TOKEN !== j.refresh_token)
  nuevo = nuevo.replace(
    /^ZOHO_REFRESH_TOKEN\s*=.*$/m,
    (l) => `# Anterior (${env.ZOHO_API_URL || 'sin dominio'}):\n# ${l}\n# ZOHO_API_URL=${env.ZOHO_API_URL || ''}\nZOHO_REFRESH_TOKEN=`,
  )
nuevo = poner(nuevo, 'ZOHO_REFRESH_TOKEN', j.refresh_token)
if (j.api_domain) nuevo = poner(nuevo, 'ZOHO_API_URL', j.api_domain)
writeFileSync(ARCHIVO, nuevo, 'utf8')

console.log(`Listo: refresh token de ${entorno} guardado en apps/api/.env.`)
console.log(`Dominio de la API: ${j.api_domain ?? '(no indicado; se mantiene ZOHO_API_URL)'}`)
console.log(`Permisos concedidos: ${j.scope ?? '(no indicados)'}`)

function poner(t, clave, valor) {
  const re = new RegExp(`^${clave}\\s*=.*$`, 'm')
  return re.test(t) ? t.replace(re, () => `${clave}=${valor}`) : `${t.replace(/\s*$/, '')}\n${clave}=${valor}\n`
}

function salir(msg) {
  console.error(msg)
  process.exit(1)
}
