import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { parseEnv } from 'node:util'
import { defineConfig } from 'vite'

// El widget se sube a Zoho (hosting de Zoho): rutas relativas y un solo HTML.
// En desarrollo, /api va a la API local con la clave de ../api/.env, que nunca llega al navegador.
export default defineConfig(({ command }) => {
  // Solo al servir en local: al compilar, el NODE_ENV=development de ../api/.env haría que Vite empaquetara
  // React en modo desarrollo (más pesado, y StrictMode arrancaría el widget dos veces dentro de Zoho).
  // Se lee el fichero y no el entorno: si quien arranca Vite define PORT, el proxy se llamaría a sí mismo sin fin.
  const envApi = path.resolve(import.meta.dirname, '../api/.env')
  const api = command === 'serve' && existsSync(envApi) ? parseEnv(readFileSync(envApi, 'utf8')) : {}
  return {
    base: './',
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
    build: {
      outDir: 'dist/app',
      emptyOutDir: true,
      // Dos páginas con el mismo código: la de personas seleccionadas y la de ediciones (src/lib/zoho.ts).
      rollupOptions: { input: ['index.html', 'ediciones.html'].map((f) => path.resolve(import.meta.dirname, f)) },
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: `http://127.0.0.1:${api.PORT || 3030}`,
          headers: { 'x-api-key': (api.API_KEYS || '').split(',')[0] },
        },
      },
    },
  }
})
