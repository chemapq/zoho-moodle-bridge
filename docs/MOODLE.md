# Preparar Moodle

Igual en el Moodle de pruebas (sanase-test) y en el real de Carlos V. Lo hace un administrador del sitio.

1. *Administración del sitio → Funciones avanzadas* → **Habilitar servicios web**.
2. *Servidor → Servicios web → Administrar protocolos* → activar **REST**.
3. *Servicios web → Servicios externos* → **Añadir** «Zoho CRM» (habilitado, solo usuarios autorizados) con estas funciones:

   | Función | Para qué |
   |---|---|
   | `core_webservice_get_site_info` | Comprobar la conexión |
   | `core_course_get_courses_by_field` | Lista de cursos y comprobar un curso |
   | `core_course_get_categories` | Filtrar por categoría con subcategorías (`MOODLE_CATEGORIAS`) |
   | `core_user_get_users_by_field` | Buscar al usuario por email |
   | `core_user_create_users` | Crear el usuario si no existe |
   | `enrol_manual_enrol_users` | Matricular |
   | `core_enrol_get_users_courses` | **Vuelta a Zoho**: progreso, finalización, último acceso y bajas |

   Opcional, para la **nota final** en la ficha de Zoho: `gradereport_user_get_grade_items`, con las capacidades
   `gradereport/user:view` y `moodle/grade:viewall` en el rol. Sin ella funciona todo lo demás.

   Opcional, para la **última unidad completada** (solo si ese campo es de texto en Zoho, `docs/ZOHO.md`):
   `core_course_get_contents` y `core_completion_get_activities_completion_status`, con las capacidades
   `moodle/course:view`, `moodle/course:viewhiddencourses` y `report/progress:view` en el rol.

   En sanase-test faltan `core_course_get_categories` y `core_enrol_get_users_courses`: sin ellas la app funciona,
   pero sin filtro de subcategorías ni progreso de vuelta.

4. Usuario técnico (p. ej. `zoho-integracion`) con un rol de sistema que tenga: `webservice/rest:use`,
   `moodle/user:create`, `moodle/user:viewdetails`, `moodle/user:viewalldetails`, `moodle/course:view`,
   `moodle/course:viewhiddencourses`, `enrol/manual:enrol`, `moodle/role:assign` (y que pueda asignar *Estudiante* y *Profesor*:
   *Definir roles → Permitir asignar roles*, fila del rol técnico),
   `moodle/course:viewparticipants` y **`report/completion:view`** (sin él, Moodle no da el progreso ni la finalización de
   nadie y no avisa: los devuelve vacíos). Añadirlo como usuario autorizado del servicio.
5. *Servicios web → Administrar tokens* → token para ese usuario y servicio → `MOODLE_TOKEN`.
6. Cada curso necesita la **matriculación manual** activa (viene por defecto).
7. Para que un curso llegue a «Finalizado» en Zoho, necesita criterios: *Curso → Más → Finalización del curso*.
   Sin ellos, Moodle nunca lo da por terminado.

Comprobaciones de la app:

- El rol de estudiante es el id 5 en una instalación estándar; si no, `MOODLE_ROL_ESTUDIANTE`.
- El de profesor es el 3 (puede editar el curso); si no, `MOODLE_ROL_PROFESOR`. Con `4`, «Profesor sin permiso de edición»:
  ve y califica, pero no cambia el contenido. Si el usuario técnico no puede asignarlo, la matrícula queda en error y lo dice.
- Los usuarios nuevos se crean con `auth=manual`, usuario = email en minúsculas (los caracteres que Moodle no admite, como el `+` de los alias, pasan a `-`) y contraseña generada que Moodle envía por correo
  (requiere el correo saliente de Moodle configurado). Otro método: `MOODLE_AUTH`.
- Si dos cuentas de Moodle comparten email, la matrícula queda en error para unificarlas a mano.
