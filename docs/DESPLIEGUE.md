# Desplegar la API (sin Docker)

Lo que va al servidor es la API de NestJS (`apps/api`), que además sirve el widget de Zoho en `/widget/`
(alojamiento externo, `docs/ZOHO.md`): al compilar la API se compila también el widget. En el servidor AWK-Dev (el de carlosv-education) el montaje concreto y el despliegue con
`deploy/deploy.sh` están en [`deploy/README.md`](../deploy/README.md). La API es una app de Node normal que necesita una base de datos PostgreSQL y una URL
pública con HTTPS, porque quien la llama son los servidores de Zoho.

```
Zoho (internet) ──HTTPS──▶ Nginx :443 ──▶ API 127.0.0.1:3030 ──▶ PostgreSQL
                                              │
                                              ├──▶ Moodle  (carlosv.awakelab.world)
                                              └──▶ Zoho API (accounts.zoho.eu, sandbox.zohoapis.eu / www.zohoapis.eu)
```

## Requisitos del servidor

- **Node 24** (`node -v`) y git.
- **PostgreSQL** 14 o superior, en el mismo servidor o accesible desde él (vale uno que ya exista).
- **Nginx** (u otro proxy) con certificado para el dominio, por ejemplo `entorno-qa-5.awakelab.world`.
- **Salida a internet** hacia Moodle y Zoho (arriba). La entrada solo por el 443: el puerto de la API no se abre.
- Unos 300 MB de memoria para la API.

## 1. Base de datos

Una base vacía y un usuario que sea su propietario. Las tablas las crea la app (paso 4).

```sql
CREATE ROLE zoho_moodle LOGIN PASSWORD '…';
CREATE DATABASE zoho_moodle_bridge OWNER zoho_moodle;
```

`DATABASE_URL=postgres://zoho_moodle:…@localhost:5432/zoho_moodle_bridge`
(si la contraseña lleva símbolos, van codificados: `@` → `%40`, `/` → `%2F`…).

## 2. Código y compilación

```bash
git clone https://github.com/chemapq/zoho-moodle-bridge.git /srv/zoho-moodle-bridge
cd /srv/zoho-moodle-bridge
npm ci                          # también genera el cliente de Prisma
npm run build -w @zmb/api       # → apps/api/dist y el widget en apps/widget/dist/app
```

Conviene que lo ejecute un usuario sin privilegios (por ejemplo `zoho-moodle`), el mismo que arrancará la API.

## 3. Variables de entorno

En `apps/api/.env` (lo leen la API y Prisma), **con permisos 600** y del usuario que arranca la API.
No se sube nunca al repo (está en `.gitignore`). La plantilla con explicaciones es `apps/api/.env.example`.
Los valores secretos los pasa quien gestiona las integraciones, por un canal seguro (no chat ni correo en claro).

| Variable | Valor |
|---|---|
| `NODE_ENV` | `production` (registros en JSON, sin depuración) |
| `PORT` / `HOST` | `3030` / `127.0.0.1` (solo la ve el proxy del mismo servidor) |
| `DATABASE_URL` | la del paso 1 (`SHADOW_DATABASE_URL` no hace falta en el servidor) |
| `API_KEYS` | la clave de la conexión `moodle_bridge` de Zoho (secreta) |
| `MOODLE_URL`, `MOODLE_TOKEN` | `https://carlosv.awakelab.world` y el token del usuario `zoho-integracion` (secreto) |
| `MOODLE_CATEGORIAS` | `22` en pruebas, `21` en producción |
| `MOODLE_ROL_ESTUDIANTE`, `MOODLE_ROL_PROFESOR`, `MOODLE_AUTH` | `5`, `3`, `manual` |
| `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN` | del Self Client de Zoho (secretos) |
| `ZOHO_ACCOUNTS_URL` | `https://accounts.zoho.eu` |
| `ZOHO_API_URL` | `https://sandbox.zohoapis.eu` en pruebas, `https://www.zohoapis.eu` en producción |
| `ZOHO_ESCRIBIR` | `true` |
| `ZOHO_MODULO_MATRICULAS` | `Matriculas_Moodle` |

Si falta una variable obligatoria o tiene un valor no válido, la API no arranca y dice cuál es.

## 4. Tablas

```bash
cd apps/api
npx prisma migrate deploy
```

Crea las tablas la primera vez y aplica las nuevas en cada actualización. Solo añade: no borra datos.

## 5. Arrancarla como servicio

Tiene que arrancar sola con el servidor y reiniciarse si se cae. **Una sola instancia**, sin modo clúster:
la API tiene tareas periódicas (la cola de matrículas cada minuto, los cursos cada 10 minutos y la
sincronización con Zoho cada hora) y con dos copias se harían dos veces.

Prueba a mano primero (`Ctrl+C` para parar):

```bash
cd apps/api && npm run start:prod      # = node --env-file-if-exists=.env dist/main.js
curl http://127.0.0.1:3030/health      # {"ok":true}
```

**Con PM2:** `pm2 start deploy/servidor/ecosystem.config.cjs` desde la raíz del repo (ya está en el repo). Equivale a:

```js
module.exports = {
  apps: [{
    name: 'zoho-moodle-bridge',
    cwd: '/srv/zoho-moodle-bridge/apps/api',
    script: 'dist/main.js',
    node_args: '--env-file-if-exists=.env',
    instances: 1,
    exec_mode: 'fork',
    max_memory_restart: '400M',
  }],
};
```

```bash
pm2 start ecosystem.config.cjs && pm2 save   # pm2 startup, una vez, para que arranque con el servidor
pm2 logs zoho-moodle-bridge
```

**O con systemd** (`/etc/systemd/system/zoho-moodle-bridge.service`):

```ini
[Unit]
Description=Puente Zoho CRM - Moodle
After=network-online.target postgresql.service

[Service]
User=zoho-moodle
WorkingDirectory=/srv/zoho-moodle-bridge/apps/api
ExecStart=/usr/bin/node --env-file=.env dist/main.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now zoho-moodle-bridge
journalctl -u zoho-moodle-bridge -f
```

## 6. HTTPS con Nginx

La API responde en la raíz de la URL que se ponga en el widget: la raíz del dominio o una ruta del proxy que
se quita antes de pasarle la petición. Sin redirecciones a un login.

Si el dominio ya lo usa otra app, la API va bajo una ruta (en AWK-Dev, `https://entorno-qa-5.awakelab.world/bridge`):
`location /bridge/ { proxy_pass http://127.0.0.1:3019/; … }`, con la barra final para que quite `/bridge`.
**No uses otro puerto**: Zoho EU e IN solo llaman a URLs externas en el 80, 443, 8011, 9001 y 8082
([limitaciones de invokeurl](https://www.zoho.com/deluge/help/web-data/invokeurl-task/limitations.html)).

```nginx
server {
    listen 443 ssl;
    server_name entorno-qa-5.awakelab.world;
    # ssl_certificate / ssl_certificate_key: los del dominio (p. ej. con certbot)

    location / {
        proxy_pass http://127.0.0.1:3030;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}
```

`/health` y `/ready` no piden clave (para la monitorización); todo `/api/*` pide la cabecera `x-api-key`.

## 7. Comprobar

Desde fuera del servidor (lo hace quien tiene la clave, con el repo y su `apps/api/.env`):

```powershell
npm run -s comprobar -w @zmb/api -- https://entorno-qa-5.awakelab.world/bridge
```

Recorre el dominio, la base de datos, la clave, Moodle, Zoho y los cursos, y dice qué falla. Con todo en ✔,
se prueba el botón en Zoho. Si el dominio cambia, hay que volver a empaquetar el widget (`docs/ZOHO.md`).

## Actualizar

```bash
cd /srv/zoho-moodle-bridge
git pull
npm ci
npm run build -w @zmb/api
cd apps/api && npx prisma migrate deploy
pm2 restart zoho-moodle-bridge          # o: sudo systemctl restart zoho-moodle-bridge
```

Las matrículas a medias no se pierden al reiniciar: la cola está en la base de datos y sigue al arrancar.
Para volver a una versión anterior: `git checkout <commit>` y los mismos pasos (las migraciones no se deshacen
solas; hasta hoy ninguna borra nada).

## Seguridad

- `apps/api/.env` con permisos 600; el puerto 3030 cerrado hacia fuera (escucha en `127.0.0.1`).
- En Moodle, restringir el token del servicio web a la IP de salida de este servidor
  (Administración → Servidor → Servicios web → Gestionar tokens).
- Los registros en producción son JSON y ocultan claves y tokens, pero llevan emails de alumnos: no enviarlos a
  servicios de terceros.
- Copias de seguridad: la base solo guarda el historial de matrículas (Zoho y Moodle siguen siendo la fuente),
  así que basta con la copia habitual del PostgreSQL.
