# Configurar Zoho CRM

Orden: sandbox → credenciales → módulo → conexión → widget → botones → probar → desplegar a producción.

## 1. Sandbox

*Configuración → Administración de datos → Sandbox → Nuevo sandbox* (si la edición de Carlos V lo incluye).
Copia la configuración de producción (módulos, campos, diseños, funciones); los datos, según el tipo de sandbox.
En **Usuarios** del sandbox, solo tu usuario. Se entra desde el selector de entorno o en `crmsandbox.zoho.eu`.

Crea allí algunas Personas de prueba **con emails tuyos**: al matricular, Moodle les envía la contraseña.

## 2. Credenciales de la API (app del puente)

La app usa un *Self Client* (API Console, `api-console.zoho.eu`) con refresh token, como carlosv-education.
Ámbitos: `ZohoCRM.modules.ALL,ZohoCRM.settings.modules.READ,ZohoCRM.settings.fields.READ`.
Con el sandbox: `ZOHO_API_URL=https://sandbox.zohoapis.eu` (mismo cliente; tu usuario debe tener acceso al sandbox).
Para probar sin escribir nada: `ZOHO_ESCRIBIR=false`.

## 3. Módulo «Matrículas Moodle»

*Configuración → Personalización → Módulos y campos → Nuevo módulo*: singular «Matrícula Moodle», plural «Matrículas Moodle».
Los **nombres de API** deben quedar exactamente así (la app escribe en ellos; están en `apps/api/src/zoho/registro-matriculas.ts`):

| Etiqueta | Tipo | Nombre de API |
|---|---|---|
| Curso (nombre del registro) | Texto | `Name` |
| Persona | Búsqueda → Personas | `Persona` |
| Lead | Búsqueda → Leads | `Lead` |
| Curso Moodle ID | Número | `Curso_Moodle_ID` |
| Usuario Moodle ID | Número | `Usuario_Moodle_ID` |
| Email Moodle | Email | `Email_Moodle` |
| Estado Moodle | Lista: Matriculado, Completado, Baja | `Estado_Moodle` |
| Progreso | Porcentaje | `Progreso` |
| Último acceso | Fecha/hora | `Ultimo_acceso` |
| Fecha matrícula | Fecha | `Fecha_matricula` |
| Rol Moodle (opcional) | Lista: Estudiante, Profesor | `Rol_Moodle` |

Con la búsqueda a Personas, cada ficha muestra su lista relacionada «Matrículas Moodle».
`ZOHO_MODULO_MATRICULAS=Matriculas_Moodle` (el nombre de API del módulo).

> **Pendiente de decidir:** si estas matrículas deben ir en el módulo existente `Matr_culas` («Informe Matrículas»).
> Solo cambia el mapeo de campos de `registro-matriculas.ts`.

### Resumen en la ficha de Personas

Además del registro por matrícula, la app rellena estos campos de **Personas** (`apps/api/src/zoho/ficha-persona.ts`).
Se detectan solos: si un campo no existe, se omite. En producción los creó Carlos V; en el sandbox, nosotros.

| Etiqueta | Nombre de API | Qué pone la app |
|---|---|---|
| Curso Online | `Curso_Online` | Añade la edición del curso, «A1 14/09»: nivel y fecha del nombre en Moodle (o la fecha de inicio). No quita ninguna |
| Estado formativo Moodle | `Estado_formativo_Moodle` | Del curso activo más reciente: Matriculado → En curso (ha entrado) → Finalizado. «Inscrito» no se usa |
| Última unidad completada Moodle | `ltima_unidad_completada_Moodle` | Lista A1/A2 (hoy): nivel del último curso terminado. Campo de texto: última unidad completada, «A1 · Unidad 3» |
| Nota final Moodle | `Nota_final_Moodle` | Nota total del último curso terminado, en la escala de Moodle |
| Fecha de finalización Moodle | `Fecha_de_finalizaci_n_Moodle` | Día en que la sincronización (cada hora) lo ve terminado |

- **Listas:** solo se escriben valores que ya sean una opción en Zoho. Para una edición nueva, hay que añadir antes su opción.
- **Baja:** sin otro curso activo, el estado se vacía, o queda en «Finalizado» si terminó alguno. Unidad, nota y fecha no se borran.
- **Finalizado, unidad, nota y fecha** necesitan que el curso tenga criterios de finalización en Moodle; la nota, además,
  una función más en el servicio (`docs/MOODLE.md`).
- Los Leads no tienen estos campos.

**Pasar a unidades completadas** (pendiente de que Carlos V lo confirme). La app ya lo hace; se activa sola cuando se den las tres cosas:

1. En Zoho, «Última unidad completada Moodle» es un campo de **texto de una línea** con el mismo nombre de API,
   `ltima_unidad_completada_Moodle`. Si al recrearlo cambia, hay que ajustarlo en `CAMPO` (`ficha-persona.ts`).
2. En Moodle, el servicio tiene las dos funciones de unidades (`docs/MOODLE.md`).
3. En cada curso, una unidad = un tema, y sus actividades tienen seguimiento de finalización. Un tema cuenta como completado
   cuando lo están todas; si hay varios, sale el más avanzado. No cuentan la sección general, los temas ocultos ni los que no tienen seguimiento.

### Profesores

La casilla **Profesor** de Personas (`Profesor`, sección «Tipo de persona») decide el rol que propone el widget; quien matricula
puede cambiarlo persona a persona. Los Leads no tienen esa casilla: se proponen como alumnos.

- **Ojo:** en producción la tienen marcada unas 15.500 personas (12/2026), y la mayoría son docentes externos, no de Carlos V.
  Unas 500 tienen también «Alumno»: el widget pide comprobar su rol.
- Las matrículas de profesor no cambian el resumen de la ficha (estado formativo, curso online…): es de lo que estudia.
- Tras una baja solo se puede volver con el mismo rol: Moodle sumaría los dos. Para cambiarlo, a mano en Moodle.
- El módulo `Profesores` no se usa: el usuario de la API no tiene permiso para leerlo.

## 4. Conexión (la clave de la API, fuera del navegador)

*Configuración → Espacio para desarrolladores → Conexiones → Crear conexión → Servicio personalizado*:

- Servicio: «Moodle Bridge». Autenticación: **Clave de API**, parámetro `x-api-key`, en **Cabecera**.
- Nombre de la conexión: «Moodle Bridge»; **nombre de enlace: `moodle_bridge`** (= `VITE_ZOHO_CONEXION`).
- *Conectar* y pegar una de las claves de `API_KEYS`.

Si Zoho pide autorizar el dominio de la API, añádelo en *Seguridad → Dominios de confianza*.

## 5. Widget

Hay dos formas de alojarlo. Los botones y la conexión son los mismos en las dos.

**Externo, servido por la API (recomendado).** La API sirve el widget en `/widget/` y cada despliegue lo
actualiza solo: no hay que volver a subir nada a Zoho. La URL de la API la saca de la suya propia.

*Espacio para desarrolladores → Widgets → Crear* (o editar el que hay): nombre «Matricular en Moodle», tipo
**Botón**, alojamiento **Externo**, URL **`https://entorno-qa-5.awakelab.world/bridge/widget/index.html`**. Comprobación: esa URL abre
una página «Matricular en Moodle» en el navegador (fuera de Zoho no hace nada más). Sandbox y producción ven el
widget del despliegue al que apunten.

**Zoho, subido como zip.** La URL de la API queda fijada al compilar, en `apps/widget/.env.production` (ahora
`https://entorno-qa-5.awakelab.world/bridge`). Si cambia el dominio o el widget: se edita ahí, se vuelve a empaquetar y se sube el zip nuevo.

```powershell
npm run empaquetar -w @zmb/widget
```

Al crearlo: nombre «Matricular en Moodle», tipo **Botón**, alojamiento **Zoho**, subir `apps/widget/dist/widget-zoho.zip`, página de índice **`/index.html`** (Zoho la busca dentro de la carpeta `app/` del zip).

## 6. Botones

*Módulos y campos → Personas → Botones → Crear botón* (y lo mismo en Leads):

- «Matricular en Moodle» · posición **Página de detalles** · acción **Abrir un widget** → el del paso 5.
- «Matricular en Moodle» · posición **Vista de lista / acción masiva** · misma acción (recibe los seleccionados, hasta 200).
- Perfiles: solo los que deban matricular.

### Botón «Matricular automáticamente» (por edición del curso online)

*Personas → Botones → Crear botón*: «Matricular automáticamente» · posición **Vista de lista → menú de utilidades**
(junto a «Más», no pide seleccionar a nadie) · acción **Abrir un widget** → «Matricular automáticamente». Solo en Personas.

Es **otro widget**, con su propia página: *Widgets → Crear*, tipo **Botón**, alojamiento **Externo**, URL
**`https://entorno-qa-5.awakelab.world/bridge/widget/ediciones.html`**. Esa página muestra siempre las ediciones
(`GET /api/ediciones`). No vale el del paso 5: en el sandbox, abierto desde este botón, recibió a todas las personas de la
lista (26) y propuso matricularlas.

- **Alumnos de una edición:** los que tienen la etiqueta `#cursoonline 18/01 A1#` en Observaciones o esa edición en
  «Curso Online». La lista de ediciones son las opciones de ese campo.
- **Curso de Moodle:** se propone si solo hay uno con ese nivel y fecha; si no, se elige.
- **Etiquetas por revisar:** sin nivel o fecha, de una edición que no existe, mal escritas o con «??». El widget dice cuántas
  hay y cuáles. Si se entiende la edición, la persona sale en su lista sin marcar.
- No se pueden marcar quienes no tienen email o ya están matriculados en ese curso desde Zoho. Los profesores salen sin marcar.
- Zoho tarda alrededor de un minuto en encontrar una etiqueta recién escrita («Actualizar»).
- El informe de Carlos V descarta algunos tipos de presupuesto; aquí no se miran los presupuestos (pendiente de confirmar).

## 7. Probar en el sandbox

Antes, `npm run -s comprobar -w @zmb/api` tiene que salir todo en ✔ (ver README, Despliegue).
Una Persona → botón en la ficha → elegir un curso → «Matricular». Comprobar en Moodle el usuario y la matrícula,
y en Zoho el registro en «Matrículas Moodle». Luego varias desde la lista. `POST /api/sincronizar` fuerza la vuelta.

## 8. Paso a producción

1. Sandbox → **Desplegar cambios**: módulo, campos, widget y botones.
2. En producción, crear de nuevo la **conexión** y conectarla con la clave (las credenciales no se despliegan).
3. En la app: `ZOHO_API_URL=https://www.zohoapis.eu`, `MOODLE_URL`/`MOODLE_TOKEN` del Moodle real,
   `MOODLE_CATEGORIAS=21` («Curso 2026/2027»; en QA es 22, las plantillas), y reiniciar.
   `npm run -s comprobar -w @zmb/api` confirma que Zoho es `production` y que el módulo existe allí.
4. Los perfiles de Zoho que matriculan tienen que ver el botón y el módulo «Matrículas Moodle» (en el sandbox faltaba y daba «Permiso denegado»).
