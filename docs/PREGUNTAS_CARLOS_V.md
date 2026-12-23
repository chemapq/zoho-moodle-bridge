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

6. **Enlace del test en Presupuestos** -> Le enviamos a Davide un correo con los pasos para crear el campo «Enlace de evaluador» y lo que lo rellena. El 23/12 el campo aún no estaba en el sandbox.
   - ¿Lo ha podido mirar? ¿Para cuándo estará en el sandbox?
   - ¿Se rellenará con un botón, solo al aceptar el presupuesto, o de las dos formas?
   - Si es al aceptarlo, ¿qué fase cuenta como «aceptado»: Confirmed o Closed Won?
   - Cuando esté, avisadnos y lo probamos juntos con un presupuesto de prueba.

7. **Paso de Lead a Persona** -> ¿Seguirá siendo manual? Los resultados del test no se ven en la Persona hasta marcar «Alumno». Os proponemos una regla en Zoho que lo marque sola cuando se convierta un Lead que tenga un test.

8. **Consentimiento comercial** -> Hoy el evaluador solo pide aceptar que se compartan los datos «para recibir orientación y servicios», y eso no se envía a Zoho como consentimiento comercial. Para añadir la casilla, necesitamos el texto aprobado por vuestra asesoría. Una propuesta: «Acepto recibir información comercial de Carlos V Education por email, teléfono o WhatsApp. Puedo retirar mi consentimiento en cualquier momento». Iría sin marcar y sería opcional.

9. **Menores de 14 años** -> Se enviarán los datos de quienes entren con el enlace de su grupo. Antes de abrirlo, ¿nos confirmáis que el consentimiento que recogen los colegios incluye la grabación de voz, la corrección con IA y guardar las grabaciones durante un curso?

10. **Alumnos de cada curso online** -> Estamos probando un botón en Personas, «Matricular automáticamente», para inscribir de una vez a todos los alumnos de una edición, por ejemplo A1 18/01. La lista sale de la etiqueta de Observaciones (`#cursoonline 18/01 A1#`) y del campo «Curso Online», y se revisa antes de confirmar.
   - Algunas etiquetas llevan «TER» detrás, por ejemplo `#cursoonline 14/09 A1# TER`. ¿Qué significa? ¿Hay que matricular a esos alumnos?
   - Vuestros informes descartan los presupuestos de Actividades, Alojamiento y Servicios Administrativos ELE. ¿Tenemos que descartarlos también? Hoy el botón no mira los presupuestos.
   - Si un alumno cancela, ¿cómo lo marcáis en Zoho? ¿Quitáis la etiqueta? Si ya estaba matriculado, ¿hay que darle de baja en Moodle?
   - ¿Podéis corregir las etiquetas mal escritas o incompletas? Hoy hay unas 10, por ejemplo `#cursoonline` sin nivel ni fecha. El botón muestra cuáles son.
   - En el A1 18/01 hay 2 alumnos sin email, y sin él no se les puede matricular. ¿Podéis completarlo?
