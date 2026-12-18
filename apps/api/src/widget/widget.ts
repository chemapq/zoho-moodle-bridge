import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';

/** Dónde deja el widget compilado `npm run build -w @zmb/widget` (también lo lanza la compilación de la API). */
export const CARPETA_WIDGET = resolve(import.meta.dirname, '../../../widget/dist/app');

/** Zoho CRM muestra los widgets externos dentro de un iframe de sus dominios (todos los centros de datos y el sandbox). */
const ZOHO = [
  'https://*.zoho.eu',
  'https://*.zoho.com',
  'https://*.zoho.in',
  'https://*.zoho.com.au',
  'https://*.zoho.jp',
  'https://*.zohocloud.ca',
  'https://*.zoho.sa',
  'https://*.zoho.com.cn',
  'https://*.zohosandbox.com',
];
export const CSP_WIDGET = `frame-ancestors 'self' ${ZOHO.join(' ')}`;

/**
 * Sirve el widget en /widget/ para usarlo en Zoho con alojamiento «Externo» (docs/ZOHO.md): cada despliegue lo
 * actualiza sin volver a subir el zip. Es público, como cualquier página: no lleva la clave, que pone la conexión
 * de Zoho. Sin el widget compilado no sirve nada y la API funciona igual.
 */
export function servirWidget(app: NestExpressApplication, carpeta = CARPETA_WIDGET): boolean {
  if (!existsSync(resolve(carpeta, 'index.html'))) return false;
  app.useStaticAssets(carpeta, {
    prefix: '/widget/',
    // Detrás de un proxy con ruta (/bridge), la redirección de /widget a /widget/ se saldría de ella.
    redirect: false,
    setHeaders: (res, ruta) => {
      res.setHeader('Content-Security-Policy', CSP_WIDGET);
      // index.html siempre fresco; el resto lleva un hash en el nombre y no cambia.
      res.setHeader('Cache-Control', ruta.endsWith('.html') ? 'no-cache' : 'public, max-age=31536000, immutable');
    },
  });
  return true;
}
