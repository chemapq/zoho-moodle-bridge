# Fase 2: funciones de Moodle disponibles para ampliar la app

El puente usa el servicio externo de Moodle de Carlos V (`https://carlosv.awakelab.world`) que ya existía.
Ese servicio incluye más funciones de las que usa la fase 1. Están listas para usarse: la app llama a cualquiera
con `moodle.call('nombre_funcion', {...})` (`apps/api/src/moodle/moodle.client.ts`).

Antes de usar una, hay que **añadir sus capacidades al rol `Integración Zoho`** del usuario técnico
(*Administración del sitio → Usuarios → Permisos → Definir roles*).

## Funciones que ya usa la fase 1

`core_webservice_get_site_info`, `core_course_get_courses_by_field`, `core_course_get_categories`,
`core_user_get_users_by_field`, `core_user_create_users`, `enrol_manual_enrol_users`, `core_enrol_get_users_courses`.

## Funciones del servicio que aún no usa la app

| Área | Función | Qué hace | Capacidades del rol |
|---|---|---|---|
| Calendario | `core_calendar_create_calendar_events` | Crear eventos de calendario | `moodle/calendar:manageentries`, `manageownentries`, `managegroupentries` |
| | `core_calendar_delete_calendar_events` | Borrar eventos | (las mismas) |
| | `core_calendar_get_calendar_events` | Consultar eventos | (las mismas) |
| Cursos | `core_course_duplicate_course` | Duplicar un curso (p. ej. desde una plantilla) | `moodle/backup:backupcourse`, `moodle/restore:restorecourse`, `moodle/course:create` |
| | `core_course_get_contents` | Contenido del curso (secciones y actividades) | `moodle/course:update`, `moodle/course:viewhiddencourses` |
| | `core_course_search_courses` | Buscar cursos por nombre, módulo, bloque o etiqueta | — |
| | `core_course_update_courses` | Modificar cursos (nombre, categoría, visibilidad, fechas…) | `moodle/course:update`, `changecategory`, `changefullname`, `changeshortname`, `changeidnumber`, `changesummary`, `visibility` |
| Matrículas | `core_enrol_get_enrolled_users` | Usuarios matriculados en un curso | `moodle/user:viewdetails`, `viewhiddendetails`, `moodle/course:useremail`, `moodle/site:accessallgroups` |
| Grupos | `core_group_add_group_members` | Añadir miembros a un grupo | `moodle/course:managegroups` |
| | `core_group_create_groups` | Crear grupos en un curso | `moodle/course:managegroups` |
| | `core_group_delete_group_members` | Quitar miembros de un grupo | `moodle/course:managegroups` |
| | `core_group_get_course_groups` | Grupos de un curso | `moodle/course:managegroups` |
| | `core_group_get_group_members` | Miembros de un grupo | `moodle/course:managegroups` |
| Roles | `core_role_assign_roles` | Asignar roles (profesor, tutor…) | `moodle/role:assign` + permitir asignar ese rol |
| | `core_role_unassign_roles` | Quitar roles | `moodle/role:assign` |
| Usuarios | `core_user_get_course_user_profiles` | Perfil de un usuario dentro de un curso | `moodle/user:viewdetails`, `viewhiddendetails`, `moodle/course:useremail` |
| | `core_user_update_users` | Modificar usuarios (nombre, email, suspender…) | `moodle/user:update` |
| Notas | `gradereport_user_get_grade_items` | Calificaciones de los alumnos de un curso | `gradereport/user:view` |

## Ideas para la fase 2

- **Grupos:** al matricular, meter al alumno en el grupo de Moodle que corresponda a su grupo de Zoho (`Grupos`).
- ~~**Notas:** llevar la nota final a Zoho~~ **Hecho** en la app; falta añadir la función en Moodle.
- **Ediciones de cursos:** duplicar un curso plantilla para una nueva edición y ofrecerlo en Zoho.
- **Datos del usuario:** cuando cambie el email o el nombre en Zoho, actualizarlo en Moodle; suspender al dar de baja.
- ~~**Profesores:** asignar el rol de profesor desde Zoho~~ **Hecho** con la casilla «Profesor» de Personas.
  Permiso para asignar el rol comprobado en el Moodle real (23/12/2026).
- **Calendario:** crear en Moodle las fechas clave del programa (inicio, exámenes).
- ~~**Widget con alojamiento externo**~~ **Hecho:** la API sirve el widget en `/widget/` (`src/widget/widget.ts`,
  con la cabecera `frame-ancestors` de los dominios de Zoho) y lo compila junto a ella (`postbuild`). El widget
  saca la URL de la API de la suya. En Zoho: alojamiento **Externo** con `https://<dominio>/widget/index.html`
  (`docs/ZOHO.md`). El zip sigue sirviendo.

## Hecho en la fase 2

- **Dar de baja** desde el widget (pestaña «Dar de baja», ficha o lista): `POST /api/bajas` **suspende** la
  matrícula con `enrol_manual_enrol_users` (`suspend: 1`), sin funciones nuevas en el servicio. Moodle conserva
  notas, progreso y grupos, y volver a matricular reactiva la misma matrícula y el mismo registro de Zoho
  (estado «Baja» ↔ «Matriculado»). `core_enrol_get_users_courses` no lista las suspendidas, así que la
  sincronización también las ve como baja. Solo afecta a matrículas hechas desde Zoho.

- **Resumen en la ficha de Personas:** curso online, estado formativo, última unidad, nota final y fecha de
  finalización (`docs/ZOHO.md`). La nota necesita añadir `gradereport_user_get_grade_items` al servicio (`docs/MOODLE.md`).

## No incluida en el servicio

- `enrol_manual_unenrol_users`: borrar la matrícula del todo (Moodle elimina también notas, progreso y grupos).
  La baja de la fase 2 suspende en su lugar. Si algún día se quiere borrar, hay que añadirla al servicio
  (capacidad `enrol/manual:unenrol`).
