# Puente Zoho ↔ Moodle (API) · QA en AWK-Dev

Mismo montaje que carlosv-education (el evaluador) en el mismo servidor (`deploy/README.md` de ese repo,
donde este script se llama `deploy2.sh`): Node + PM2 + Nginx, sin Docker. Solo va la API (`apps/api`); el
widget se sube a Zoho como zip.

URL: **https://entorno-qa-5.awakelab.world/bridge**: mismo dominio que carlosv-education, bajo la ruta `/bridge` (las dos apps usan `/api`). No sirve
otro puerto: Zoho EU solo llama a URLs externas en el 80, 443, 8011, 9001 y 8082
([limitaciones de invokeurl](https://www.zoho.com/deluge/help/web-data/invokeurl-task/limitations.html)), y con el 8443 el widget no llegaba a la API.
Comprobación: `/ready` → `{"ok":true}`.

## Para el desarrollador

1. Se usa **la misma clave que el evaluador** (`~/.ssh/carlosv_deploy`). Si aún no la tienes, créala y envía
   **solo la pública** (`.pub`) a Leonardo:
   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/carlosv_deploy -C "carlosv-deploy <tu nombre>"
   ```
2. Despliega con [`deploy.sh`](deploy.sh) (en Windows, desde Git Bash):
   ```bash
   ./deploy/deploy.sh deploy            # último commit de main
   ./deploy/deploy.sh deploy <sha>      # un commit concreto de main (también sirve para volver atrás)
   ./deploy/deploy.sh status            # commit desplegado, proceso y /ready
   ./deploy/deploy.sh logs              # últimas 200 líneas del registro de la API
   ```
   Si la clave está en otra ruta: `CARLOSV_DEPLOY_KEY=/ruta/clave ./deploy/deploy.sh status`.
3. Con el despliegue hecho: `npm run -s comprobar -w @zmb/api` (todo en ✔) y el botón en Zoho.

Qué hace `deploy` en el servidor ([`servidor/deploy-zoho-moodle-bridge`](servidor/deploy-zoho-moodle-bridge)):
trae `origin/main`, se coloca en el commit pedido (que tiene que estar en `main`), `npm ci`, compila la API,
aplica las migraciones (`prisma migrate deploy`, solo añaden), reinicia con PM2 y espera a que `/ready`
responda. Si algo falla, vuelve sola al commit anterior y lo enseña en la salida. Solo hay un despliegue a la vez.

La clave no da shell ni túneles: solo esas cuatro órdenes. En el servidor la recibe un despachador
(`deploy-carlosv-dispatch`): `bridge <orden>` va a este proyecto; `evaluador <orden>` o la orden sin prefijo, al
evaluador. Las variables (`apps/api/.env`) no se tocan desde
aquí; si hace falta cambiar alguna, se le pide a Leonardo.

## En el servidor (AWK-Dev, para Awakelab)

| | |
|---|---|
| Código | `/projects/zoho-moodle-bridge` (usuario `ubuntu`, rama `main`, HEAD desacoplado tras cada despliegue) |
| Variables | `/projects/zoho-moodle-bridge/apps/api/.env` (600). Se lo pasa Chema por un canal seguro |
| Proceso | PM2 `zoho-moodle-bridge`, Node 24.21.0, `127.0.0.1:3019`, 1 instancia fork, `max_memory_restart 400M`. Ecosystem de AWK-Dev fuera del repo: `ecosystem.awkdev.config.cjs` (en `.git/info/exclude`); el del repo, [`servidor/ecosystem.config.cjs`](servidor/ecosystem.config.cjs), es la base genérica |
| Registros | `/projects/zoho-moodle-bridge/logs/api.log` (JSON), despliegues en `/var/log/deploy-zoho-moodle-bridge.log` |
| Nginx | `location /bridge/` en el `server` del 443 de `/etc/nginx/sites-available/entorno-qa-5.awakelab.world` (el del evaluador) → `127.0.0.1:3019/`, quitando `/bridge`. Copia previa: `/root/entorno-qa-5.nginx.bak-2026-12-18` |
| Base | Lightsail `awk-factory` (el mismo PostgreSQL que el evaluador), base `zoho_moodle_bridge`, rol `zoho_moodle` |
| Script | `/usr/local/bin/deploy-zoho-moodle-bridge`: el de [`servidor/`](servidor/deploy-zoho-moodle-bridge) con Node 24 (`nvm use 24.21.0`), el ecosystem de AWK-Dev y el lock en `/var/lock`. No se actualiza solo con el repo |
| Clave | `~ubuntu/.ssh/authorized_keys` con `command="/usr/local/bin/deploy-carlosv-dispatch"` (desde el 18-12-2026, compartida con el evaluador) |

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
3. **Nginx**: una ruta `/bridge/` dentro del `server` del 443 que ya tiene el evaluador (no choca con su `/api`):
   ```nginx
   location /bridge/ {
       proxy_pass http://127.0.0.1:3019/;   # la barra final quita /bridge antes de pasarlo a la API
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_read_timeout 60s;
   }
   ```
   Comprobación: `curl https://entorno-qa-5.awakelab.world/bridge/ready` → `{"ok":true}`.
4. **Script de despliegue:**
   ```bash
   sudo install -m 755 deploy/servidor/deploy-zoho-moodle-bridge /usr/local/bin/
   sudo install -o ubuntu -m 644 /dev/null /var/log/deploy-zoho-moodle-bridge.log
   ```
   El alta de cada clave de desarrollador es la del evaluador, una línea en `~ubuntu/.ssh/authorized_keys`
   que pasa por el despachador:
   ```
   command="/usr/local/bin/deploy-carlosv-dispatch",restrict ssh-ed25519 AAAA… carlosv-deploy <nombre>
   ```
5. **Salida a internet** hacia `carlosv.awakelab.world` (Moodle), `accounts.zoho.eu` y `sandbox.zohoapis.eu`
   (en producción `www.zohoapis.eu`). En Moodle conviene limitar el token a la IP de este servidor.

El script del servidor está en el repo pero **no se actualiza solo**: si cambia, hay que volver a instalarlo
(paso 4). Guía general, sin las particularidades de AWK-Dev: [`docs/DESPLIEGUE.md`](../docs/DESPLIEGUE.md).
