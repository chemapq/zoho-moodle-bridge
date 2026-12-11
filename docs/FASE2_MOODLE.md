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
- **Notas:** llevar la nota final a Zoho junto con el progreso, en la sincronización horaria.
- **Ediciones de cursos:** duplicar un curso plantilla para una nueva edición y ofrecerlo en Zoho.
- **Datos del usuario:** cuando cambie el email o el nombre en Zoho, actualizarlo en Moodle; suspender al dar de baja.
- **Profesores:** asignar el rol de profesor o tutor desde Zoho (módulo `Profesores`).
- **Calendario:** crear en Moodle las fechas clave del programa (inicio, exámenes).
- **Widget con alojamiento externo (posibilidad):** que la API sirva el widget (p. ej. en `/widget/`) en vez
  de subirlo a Zoho como zip. Cada despliegue lo actualizaría solo y la URL de la API dejaría de fijarse al
  compilar (`apps/widget/.env.production` desaparece). Pasos: servir `apps/widget/dist/app` con
  `@nestjs/serve-static` y compilar el widget en el despliegue (`docs/DESPLIEGUE.md`); cabecera CSP `frame-ancestors` que permita
  los dominios de Zoho (si no, sale en blanco); en Zoho, editar el widget a alojamiento **Externo** con
  `https://<dominio>/widget/index.html`. Conexión y botones no cambian. A tener en cuenta: el sandbox y
  producción ven el widget del despliegue al que apunten. Hacerlo cuando la API esté estable, antes o
  después de producción.

## No incluida en el servicio

- `enrol_manual_unenrol_users`: dar de baja a alguien de un curso desde Zoho. Si se quiere esa opción,
  hay que añadirla al servicio (capacidad `enrol/manual:unenrol`).
