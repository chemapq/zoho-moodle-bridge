import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { defineConfig, loadEnv } from 'vite'

// El widget se sube a Zoho (hosting de Zoho): rutas relativas y un solo HTML.
// En desarrollo, /api va a la API local con la clave de ../api/.env, que nunca llega al navegador.
export default defineConfig(({ mode }) => {
  const api = loadEnv(mode, path.resolve(import.meta.dirname, '../api'), '')
  return {
    base: './',
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
    build: { outDir: 'dist/app', emptyOutDir: true },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: `http://localhost:${api.PORT || 3030}`,
          headers: { 'x-api-key': (api.API_KEYS || '').split(',')[0] },
        },
      },
    },
  }
})
