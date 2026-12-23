# Preguntas para Carlos V · Zoho y Moodle

*Para la próxima reunión. Actualizadas el 23/12/2026.*

1. **Matrícula automática (importante)** -> Hoy se matricula con el botón «Matricular en Moodle» de la ficha de la Persona, y así seguirá de momento. Si queréis que sea automática:
   - ¿Qué la dispara: aceptar el presupuesto o confirmar el pago?
   - ¿En qué campo de Zoho está el curso que ha comprado el alumno?
   - ¿Cómo sabemos qué alumnos incluye cada presupuesto?
   - Si se paga a plazos, ¿se matricula con el primer pago o con el último?

2. **Cuándo está «Finalizado» un alumno** -> Zoho mostrará «Finalizado», la nota final y la fecha cuando el alumno complete el curso en Moodle, no cuando llegue la fecha de fin. Para eso, cada curso necesita criterios de finalización.
   - ¿Qué tiene que hacer un alumno para completar el A1? ¿Y el A2? Por ejemplo: todas las actividades, un porcentaje o aprobar el examen final.
   - Si hay que aprobar, ¿con qué nota mínima?
   - ¿Podéis configurarlo en las plantillas de A1 y A2 y en los cursos ya creados, empezando por el A1 del 18 de enero? Nosotros lo comprobamos con un alumno de prueba.

3. **Última unidad completada** -> El campo de Personas es una lista con A1 y A2, así que muestra el último nivel terminado. ¿Os basta, o necesitáis ver la unidad, por ejemplo «A1 · Unidad 3»? Si la necesitáis, hay que cambiar el campo a texto, y cada unidad tiene que ser un tema del curso con seguimiento en sus actividades.

4. **Ediciones de los cursos** -> En «Curso Online» hay opciones para A1 23/11, A2 23/11 y A2 22/02, pero no vemos esos cursos en Moodle. ¿Están por crear? Además, el A1 del 14/09/2026 tiene como fecha de fin el 16/09/2026: ¿es un error?

5. **Presupuesto de los alumnos de grupo (necesitamos que creéis dos campos)** -> Cuando un alumno entra al test con el enlace de su grupo, el Lead lleva el presupuesto solo como texto en la descripción, y hay que asignarlo a mano al pasarlo a Persona. Para que pase solo:
   - En **Leads**, cread un campo de **búsqueda a Presupuestos**, con nombre de API `Presupuestos`, igual que en Personas.
   - En **Leads**, cread también un campo **numérico** «ID presupuesto Grupo», con nombre de API `ID_presupuesto_grupo`, igual que en Personas.
   - En el **mapeo de conversión** de Lead a Persona, unid cada uno con su campo de Personas. De paso, añadid **«Tipo de entrada»** del subformulario del test, que hoy llega vacío a la Persona por no estar en ese mapeo.
   - ¿Quién lo hace y para cuándo? Hacedlo primero en el sandbox y avisadnos: nosotros haremos que el evaluador rellene los dos campos, y lo probamos juntos antes de pasarlo a producción.
   - Si Zoho les pone otro nombre de API, decidnos cuál.

6. **Enlace del test en Presupuestos** -> El campo «Enlace de evaluador» aún no existe en Presupuestos del sandbox. La función y los pasos están preparados. ¿Lo creáis vosotros o nos dais permiso para crearlo? ¿Preferís un botón, que se rellene solo al aceptar el presupuesto, o las dos cosas? Si es al aceptarlo, ¿qué fase cuenta como «aceptado»: Confirmed o Closed Won?

7. **Paso de Lead a Persona** -> ¿Seguirá siendo manual? Los resultados del test no se ven en la Persona hasta marcar «Alumno». Os proponemos una regla en Zoho que lo marque sola cuando se convierta un Lead que tenga un test.

8. **Consentimiento comercial** -> Hoy el evaluador solo pide aceptar que se compartan los datos «para recibir orientación y servicios», y eso no se envía a Zoho como consentimiento comercial. Para añadir la casilla, necesitamos el texto aprobado por vuestra asesoría. Una propuesta: «Acepto recibir información comercial de Carlos V Education por email, teléfono o WhatsApp. Puedo retirar mi consentimiento en cualquier momento». Iría sin marcar y sería opcional.

9. **Menores de 14 años** -> Se enviarán los datos de quienes entren con el enlace de su grupo. Antes de abrirlo, ¿nos confirmáis que el consentimiento que recogen los colegios incluye la grabación de voz, la corrección con IA y guardar las grabaciones durante un curso?
