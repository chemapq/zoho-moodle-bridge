// Empaqueta el widget para subirlo a Zoho CRM (hosting de Zoho): dist/widget-zoho.zip
// con plugin-manifest.json y la web en app/. En Zoho, «Página de índice»: /index.html (relativa a app/)
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { zipSync } from 'fflate'

const raiz = join(import.meta.dirname, 'dist')
const archivos = { 'plugin-manifest.json': readFileSync(join(import.meta.dirname, 'plugin-manifest.json')) }
const recorrer = (dir) => {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) recorrer(p)
    else archivos[relative(raiz, p).split(sep).join('/')] = readFileSync(p)
  }
}
recorrer(join(raiz, 'app'))
writeFileSync(join(raiz, 'widget-zoho.zip'), zipSync(archivos))
console.log(`dist/widget-zoho.zip: ${Object.keys(archivos).length} archivos`)
