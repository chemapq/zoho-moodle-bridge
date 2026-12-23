# Puente Zoho CRM ↔ Moodle

Matricula en Moodle a personas de Zoho CRM (una desde su ficha o varias desde la vista de lista)
y devuelve a Zoho el estado, el progreso y el último acceso de cada matrícula.

```
Zoho CRM ── botón ──▶ widget (React, alojado en Zoho)
                         │  conexión de Zoho (añade x-api-key)
                         ▼
                 API del puente (NestJS + Postgres) ──▶ Moodle (servicios web REST)
                         ▲                               │
                         └──── cada hora: progreso ◀─────┘
                         └──▶ Zoho: registro de la matrícula (módulo «Matrículas Moodle»)
```

| Carpeta | Qué es |
|---|---|
| `apps/api` | API NestJS 12 + Prisma 7.9.1 (PostgreSQL). Cursos, matrículas en cola con reintentos, sincronización de vuelta. |
| `apps/widget` | Widget de Zoho CRM: React + Vite + Tailwind + shadcn/ui. Se sube a Zoho como zip. |
| `docs/MOODLE.md` | Preparar Moodle (servicio web, usuario técnico, token). |
| `docs/ZOHO.md` | Sandbox, Self Client, módulo de matrículas, conexión, widget y botones; paso a producción. |

## Cómo funciona

1. El botón **Matricular en Moodle** (ficha o lista) abre el widget con los registros seleccionados. El widget
   lo sirve la propia API en `/widget/` (alojamiento externo en Zoho) o se sube a Zoho como zip (`docs/ZOHO.md`).
2. El widget lista los cursos de Moodle (copia local que se refresca cada 10 min) y envía `POST /api/matriculas`.
3. La API crea un **lote** y responde al momento (202). En segundo plano, por cada persona: lee nombre y email
   de Zoho, busca el usuario en Moodle por email (o lo crea: Moodle le envía la contraseña), lo matricula como
   estudiante o como profesor y crea el registro en Zoho. Repetir no duplica nada.

   **Profesores:** el widget propone inscribir como profesor a quien tiene marcada la casilla «Profesor» en Personas,
   lo avisa antes de matricular y deja cambiar el rol de cada uno (`docs/ZOHO.md`).
4. El widget consulta `GET /api/lotes/:id` hasta que termina y muestra el resultado por persona.
5. **Dar de baja** (pestaña del mismo widget): `POST /api/bajas` suspende la matrícula en Moodle (conserva notas
   y progreso; volver a matricular la reactiva) y pone «Baja» en el registro de Zoho. Solo afecta a matrículas
   hechas desde Zoho.
6. Cada hora, `SyncService` lee de Moodle el progreso, la finalización y el último acceso, detecta bajas y
   actualiza Zoho. Lo que no se pudo escribir en Zoho se reintenta ahí.

Errores: los de datos (sin email, usuario suspendido, email con varias cuentas) quedan en error al momento;
los de red o del servidor se reintentan hasta 3 veces (cada minuto).

## API

Todas las rutas `/api/*` piden la cabecera `x-api-key`. Contrato completo en `/docs` (OpenAPI).

| Ruta | |
|---|---|
| `GET /api/cursos?q=&categoria=&ocultos=` | Cursos ofrecidos (visibles por defecto) |
| `GET /api/categorias` | Categorías con número de cursos |
| `POST /api/cursos/refrescar` | Releer los cursos de Moodle ahora |
| `POST /api/personas` | `{ modulo, ids }` → nombre, email y casillas «Profesor» y «Alumno» de cada persona en Zoho |
| `POST /api/matriculas` | `{ modulo: "Contacts"\|"Leads", ids: [...], cursoId, profesores?: [ids], solicitante? }` → 202 `{ lote }`. Sin `profesores`, todos como estudiantes |
| `POST /api/bajas` | `{ modulo, ids, cursoId, solicitante? }` → 200 con el resultado por persona: suspende la matrícula en Moodle y marca «Baja» en Zoho |
| `GET /api/lotes/:id` | Estado del lote y de cada persona |
| `GET /api/personas/:modulo/:id/matriculas` | Matrículas de una persona |
| `POST /api/sincronizar` | Sincronización Moodle → Zoho ahora |
| `GET /api/estado` | Diagnóstico: conexión real con Moodle (y sus 7 funciones), Zoho (sandbox o producción, módulo) y cursos ofrecidos |
| `GET /health`, `GET /ready` | Salud (sin clave) |
| `GET /widget/index.html` | El widget, para el alojamiento externo de Zoho (sin clave; no lleva ningún secreto) |

## Desarrollo

Requisitos: Node 24. La base local la da `prisma dev` (no hace falta instalar PostgreSQL).

```powershell
npm install
cd apps/api
npx prisma dev -n zoho-moodle-bridge --detach   # Postgres local; copia sus URLs en .env
copy .env.example .env                           # y rellena Moodle y Zoho
npx prisma migrate deploy
npm run start:dev                                # http://localhost:3030/docs
```

Widget en el navegador, fuera de Zoho (usa la API local con la clave de `apps/api/.env`, vía proxy):

```powershell
npm run dev -w @zmb/widget   # http://localhost:5173/?modulo=Contacts&ids=<id de Zoho>
```

Tests (Postgres en memoria con PGlite; Moodle y Zoho simulados): `npm test`.

## Despliegue

- **API:** Node 24 + PostgreSQL + Nginx con HTTPS, sin Docker. Paso a paso en [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md);
  en el servidor AWK-Dev, junto a carlosv-education y con `deploy/deploy.sh`: [`deploy/README.md`](deploy/README.md).
  Necesita HTTPS público: Zoho la llama desde sus servidores. Una sola instancia.
- **Widget:** `VITE_API_URL=https://… npm run empaquetar -w @zmb/widget` → `apps/widget/dist/widget-zoho.zip`,
  que se sube en Zoho (ver `docs/ZOHO.md`).
- **Comprobar el despliegue** (desde cualquier equipo con `apps/api/.env`, cuya primera clave de `API_KEYS` sea la del servidor):

  ```powershell
  npm run -s comprobar -w @zmb/api                   # la URL de apps/widget/.env.production
  npm run -s comprobar -w @zmb/api -- https://otra-url
  ```

  Dice en una línea qué falla: no despliega / página web en lugar de la API, base de datos, clave, Moodle, Zoho o cursos.
  Con todo en ✔ ya se puede probar el botón en Zoho.
- Pruebas → producción: cambiar `MOODLE_URL`/`MOODLE_TOKEN` y `ZOHO_API_URL` (sandbox → www) con sus credenciales.
