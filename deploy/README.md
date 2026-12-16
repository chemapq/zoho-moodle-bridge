# Puente Zoho ↔ Moodle (API) · QA en AWK-Dev

Mismo montaje que carlosv-education en el mismo servidor (`deploy/README.md` de ese repo): Node + PM2 +
Nginx, sin Docker. Solo va la API (`apps/api`); el widget se sube a Zoho como zip.

URL: **pendiente de subdominio propio** (entorno-qa-5 ya es de carlosv-education y las dos apps usan `/api`).
Comprobación: `/ready` → `{"ok":true}`.

## Para el desarrollador

1. Crea una clave solo para esto y envía **solo la pública** (`.pub`) a Leonardo:
   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/zoho_moodle_deploy -C "zoho-moodle-deploy <tu nombre>"
   ```
2. Cuando Leonardo confirme que está dada de alta, despliega con [`deploy.sh`](deploy.sh) (en Windows, desde Git Bash):
   ```bash
   ./deploy/deploy.sh deploy            # último commit de main
   ./deploy/deploy.sh deploy <sha>      # un commit concreto de main (también sirve para volver atrás)
   ./deploy/deploy.sh status            # commit desplegado, proceso y salud
   ./deploy/deploy.sh logs              # últimas 200 líneas del registro de la API
   ```
   Si la clave está en otra ruta: `ZMB_DEPLOY_KEY=/ruta/clave ./deploy/deploy.sh status`.
3. Con el despliegue hecho: `npm run -s comprobar -w @zmb/api -- https://<subdominio>` (todo en ✔) y el botón en Zoho.

Qué hace `deploy` en el servidor ([`servidor/deploy-zoho-moodle-bridge`](servidor/deploy-zoho-moodle-bridge)):
trae `origin/main`, se coloca en el commit pedido (que tiene que estar en `main`), `npm ci`, compila la API,
aplica las migraciones (`prisma migrate deploy`, solo añaden), reinicia con PM2 y espera a que `/ready`
responda. Si algo falla, vuelve sola al commit anterior y lo enseña en la salida. Solo hay un despliegue a la vez.

La clave no da shell ni túneles: solo esas cuatro órdenes. Las variables (`apps/api/.env`) no se tocan desde
aquí; si hace falta cambiar alguna, se le pide a Leonardo.

## En el servidor (AWK-Dev, para Awakelab)

| | |
|---|---|
| Código | `/projects/zoho-moodle-bridge` (usuario `ubuntu`, rama `main`, HEAD desacoplado tras cada despliegue) |
| Variables | `/projects/zoho-moodle-bridge/apps/api/.env` (600). Se lo pasa Chema por un canal seguro |
| Proceso | PM2 de `ubuntu`, `zoho-moodle-bridge`, Node 24, `127.0.0.1:3019`, 1 instancia fork, `max_memory_restart 400M`. Fichero [`servidor/ecosystem.config.cjs`](servidor/ecosystem.config.cjs) (en el repo) |
| Registros | `/projects/zoho-moodle-bridge/logs/api.log` (JSON), despliegues en `/var/log/deploy-zoho-moodle-bridge.log` |
| Nginx | sitio del subdominio nuevo → `127.0.0.1:3019` |
| Base | Lightsail `awk-factory` (el mismo PostgreSQL que carlosv-education), base `zoho_moodle_bridge`, rol `zoho_moodle` |
| Script | `/usr/local/bin/deploy-zoho-moodle-bridge` (forced command) |

### Puesta en marcha (una vez)

1. **Base** en `awk-factory`; la URL va en `DATABASE_URL` del `.env`:
   ```sql
   CREATE ROLE zoho_moodle LOGIN PASSWORD '…';
   CREATE DATABASE zoho_moodle_bridge OWNER zoho_moodle;
   ```
2. **Código y primera compilación** (como `ubuntu`):
   ```bash
   git clone https://github.com/chemapq/zoho-moodle-bridge.git /projects/zoho-moodle-bridge
   cd /projects/zoho-moodle-bridge
   # apps/api/.env (600) con lo que pasa Chema, rellenando DATABASE_URL
   npm ci && npm run build -w @zmb/api
   (cd apps/api && npx prisma migrate deploy)
   pm2 start deploy/servidor/ecosystem.config.cjs && pm2 save
   curl http://127.0.0.1:3019/ready      # {"ok":true}
   ```
   Si el repo es privado, una deploy key de solo lectura en GitHub para `ubuntu`.
3. **Nginx** con certificado (certbot), la API en la raíz del subdominio:
   ```nginx
   server {
       listen 443 ssl;
       server_name <subdominio>;
       location / {
           proxy_pass http://127.0.0.1:3019;
           proxy_set_header Host $host;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
           proxy_read_timeout 60s;
       }
   }
   server { listen 80; server_name <subdominio>; return 301 https://$host$request_uri; }
   ```
4. **Script de despliegue:**
   ```bash
   sudo install -m 755 deploy/servidor/deploy-zoho-moodle-bridge /usr/local/bin/
   sudo install -o ubuntu -m 644 /dev/null /var/log/deploy-zoho-moodle-bridge.log
   ```
   Y el alta de cada clave de desarrollador, una línea en `~ubuntu/.ssh/authorized_keys`:
   ```
   command="/usr/local/bin/deploy-zoho-moodle-bridge",restrict ssh-ed25519 AAAA… zoho-moodle-deploy <nombre>
   ```
5. **Salida a internet** hacia `carlosv.awakelab.world` (Moodle), `accounts.zoho.eu` y `sandbox.zohoapis.eu`
   (en producción `www.zohoapis.eu`). En Moodle conviene limitar el token a la IP de este servidor.

El script del servidor está en el repo pero **no se actualiza solo**: si cambia, hay que volver a instalarlo
(paso 4). Guía general, sin las particularidades de AWK-Dev: [`docs/DESPLIEGUE.md`](../docs/DESPLIEGUE.md).
