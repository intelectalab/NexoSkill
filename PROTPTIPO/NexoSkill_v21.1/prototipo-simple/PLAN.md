# NexoSkill · Plan de trabajo de la versión simple

Son 14 paquetes, de `S01` a `S14`. Reemplazan a los 54 de `../docs/05_Plan_de_Trabajo_Unico.md`, que queda como referencia de detalle: la columna **Detalle** dice qué paquetes `P##` consultar, y de ellos solo vale lo que entra en `ALCANCE.md`.

Los paquetes ordenan el trabajo; no son versiones recortadas.

## Orden

```text
S01 → S02 → S03 ─┬→ S05 ─┬→ S10 ──→ S13 → S14
      S01 → S04 ─┘       ├→ S11
                         └→ S12
      S03 → S06 ─┬→ S07  S08  S09
                 └→ S10  S11  S12
```

S07, S08 y S09 pueden ir a la vez. S10, S11 y S12 necesitan S05 y S06. S14 cierra todo.

| N.º | Paquete | Detalle |
|---|---|---|
| S01 | Proyecto nuevo | P01 |
| S02 | Base de datos e instituciones | P02, P35 en parte |
| S03 | Personas e ingreso | P03 |
| S04 | Aspecto y navegación | P39, P21, P34 en parte |
| S05 | Cursos, contenido y matrículas | P48, P29, P38 en parte |
| S06 | Motor, banco y 9 tipos básicos | P05, P06, P08 en parte |
| S07 | 12 tipos: lectura, idiomas y juegos | P06, P08 |
| S08 | 9 tipos: explorar y decidir | P06, P08, P41 en parte |
| S09 | 10 tipos: matemática y ciencias | P06, P07, P08 |
| S10 | Cuestionarios, tareas y notas | P10, P23, P49 en parte |
| S11 | Practicar y Mi ruta | P11, P38, P42 en parte |
| S12 | Participar, video y clases en vivo | P31, P38, P24 en parte |
| S13 | Certificados, calendario, asistencia y paneles | P52, P32 en parte |
| S14 | Salida a producción | P22 |

## Terminado significa
1. Cada punto de **Acepta** tiene su prueba automática, y pasa.
2. La guardia y las pruebas de aislamiento pasan: una institución nunca ve datos de otra, ni un alumno los de otro.
3. Se usa a 360 px y con teclado.
4. Tiene estados vacío, cargando, error y sin permiso.

## Paquetes

### S01 · Proyecto nuevo
**Hecho el 21/12/2026.** Laravel, React, PostgreSQL, Redis y el servicio de matemática, con Docker para desarrollo y pruebas automáticas al subir cambios.
- **Acepta:** un comando levanta todo en una máquina limpia; una pantalla comprueba base, Redis, colas y servicio de matemática.

### S02 · Base de datos e instituciones
Separación por institución desde el primer día. Cada una tiene su dirección, su nombre y su color. NexoSkill las crea, suspende y reactiva desde una pantalla mínima, solo para el equipo de NexoSkill y separada de las aulas. El administrador de una institución solo ve la suya.

**Hecho el 21/12/2026.** El esquema recortado está en `../../../plataforma/database/sql/`: 80 tablas en lugar de 222. Desde ahora manda ese, no el del kit. El logo se sube en S05, con los archivos; la bandeja de salida de correos funciona desde S03.
- **Acepta:** el esquema recortado se crea sobre una base vacía; dos instituciones de prueba no se ven entre sí por ninguna ruta; suspender una no afecta a la otra; la aplicación no arranca con un rol privilegiado.
- **Tablas:** `tenants` `tenant_settings` `platform_admins` `outbox_events` `audit_events`

### S03 · Personas e ingreso
**Hecho el 21/12/2026.** Cada persona tiene un solo rol. Alumno, docente y administrador. Ingreso con correo o con código, recuperación de contraseña, invitaciones y carga de alumnos por lista. La autorización del apoderado de un menor de 14 la registra el administrador; no hay portal de familias.
- **Acepta:** varios intentos fallidos bloquean por un tiempo; recuperar la contraseña responde igual exista o no el correo; un docente no se da otro rol; un menor de 14 sin autorización no activa su cuenta; una lista con filas dañadas carga las demás y dice cuáles fallaron.
- **Tablas:** `users` `user_credentials` `auth_tokens` `roles` `permissions` `role_permissions` `user_roles` `learner_profiles` `guardian_links` `consents`

### S04 · Aspecto y navegación
**Hecho el 21/12/2026.** Las opciones del menú que aún no existen muestran «estará lista pronto». El tema claro u oscuro se elige en cada equipo. Los componentes del prototipo simple, claro y oscuro, los menús cortos por rol y la pantalla *Apariencia*. Colores y espacios salen de variables, para que cada institución use su marca sin tocar código.
- **Acepta:** los tres menús coinciden con `ALCANCE.md`; con 10 colores de marca distintos el texto se sigue leyendo (4.5 a 1); sin desborde a 360 px.

### S05 · Cursos, contenido y matrículas
**Hecho el 21/12/2026.** El logo de la institución se sube en *Apariencia*. Las secciones de alumnos son los grupos de la institución (`groups`). Curso por secciones con texto, archivo, audio, enlace, página, carpeta y libro. Borrador y versión publicada, condiciones para abrir un elemento, avance, docentes del curso, secciones de alumnos y matrícula por persona, por lista o por sección.
- **Acepta:** el alumno solo recibe lo publicado; matricular dos veces no duplica; el enlace de un archivo vence y no sirve a otra persona; un archivo infectado no se entrega; un docente solo edita sus cursos.
- **Tablas:** `files` `courses` `course_teachers` `course_sections` `course_resources` `course_activities` `groups` `group_members` `enrollments` `course_item_rules` `course_item_prerequisites` `resource_files` `book_pages` `book_reading`
- **Por diseñar:** versión publicada del curso y avance de la matrícula

### S06 · Motor, banco y 9 tipos básicos
**Hecho el 21/12/2026.** Las preguntas se responden dentro del curso, en un elemento nuevo llamado *Actividad*, que todavía no cuenta para la nota (S10). Las respuestas abiertas se envían y quedan por calificar hasta S10. Las imágenes en preguntas llegan con S08, que trae su licencia.
Lo que comparten todas las actividades: guardar la pregunta, esconder la respuesta, corregir en el servidor, mostrar pista y explicación. Banco general y banco del curso, con versiones. Formularios y vista del alumno de los 9 tipos de *Para cualquier curso*.
- **Acepta:** cada tipo tiene casos correcto, parcial, incorrecto, vacío y manipulado; la respuesta correcta nunca llega al navegador antes de tiempo; editar una pregunta publicada no cambia notas anteriores; un docente crea y publica cada tipo sin ayuda.
- **Tablas:** `question_banks` `question_kinds` `questions` `question_versions` `question_version_secrets` `skills` `skill_prerequisites` `course_bank_questions`

### S07 · 12 tipos: lectura, idiomas y juegos
**Hecho el 21/12/2026.** Las grabaciones se guardan y quedan por calificar: la pantalla para que el docente las oiga y las califique llega con S10. Se probó con un micrófono simulado; falta una prueba con uno real.
Los 5 de *Lectura e idiomas* y los 7 de *Juegos*, cada uno con su formulario. *Hablar* no usa IA: el alumno se graba y lo califica el docente.
- **Acepta:** lo mismo que S06 por cada tipo; los juegos se resuelven también con teclado y toque; una grabación solo la oyen su autor y sus docentes.

### S08 · 9 tipos: explorar y decidir
**Hecho el 21/12/2026.** La biblioteca de imágenes es de cada institución y empieza vacía: se sube el archivo con lo que se ve, su autor, su licencia y su fuente. Los dibujos de los ejemplos son propios y no se pueden publicar.
Los de *Explorar y decidir*, con su formulario. Los que usan imagen guardan fuente y licencia.
- **Acepta:** lo mismo que S06 por cada tipo; un docente arma «partes del corazón» con 6 puntos en menos de 10 minutos; no se publica una imagen sin fuente y licencia.
- **Tablas:** `file_annotations`
- **Por diseñar:** biblioteca de imágenes con su licencia

### S09 · 10 tipos: matemática y ciencias
**Hecho el 21/12/2026.** El editor de fórmulas es propio y ligero: se escribe como texto y se ve dibujado. El desarrollo paso a paso se envía y queda por calificar hasta S10. En los circuitos se pide voltaje, corriente, potencia, Thévenin, potencia máxima, una función del tiempo o un resultado con fórmula; los incisos de dibujar una curva, de intervalo y de elección no se hicieron.
Los de *Matemática y ciencias*, con su formulario, editor de fórmulas y variantes por alumno.
- **Acepta:** pasan los casos de `math_evaluator.py` y `circuit_solver.py`; la misma semilla da la misma variante; si el servicio de matemática se cae, no se pierde el intento ni se marca incorrecto.

### S10 · Cuestionarios, tareas y notas
**Hecho el 21/12/2026.** Los juegos y los casos por pasos no entran en un cuestionario, porque dicen al momento si acertó. La *Actividad* es para practicar y no cuenta para la nota. Las fechas van en la condición del elemento, así que `assessment_assignments` quedó sin usar.
Cuestionario con tiempo, intentos y orden al azar; tarea con archivos y plazo; *Por calificar*; calificaciones con pesos y escala por institución.
- **Acepta:** el tiempo lo controla el servidor; recargar retoma el intento; 20 cierres a la vez dan un solo resultado; la nota coincide con `CourseGrade.php`; cambiar una nota exige motivo y guarda la anterior.
- **Tablas:** `assessments` `assessment_items` `assessment_assignments` `submissions` `submission_items` `submission_answers` `manual_reviews` `grade_overrides` `tasks` `task_submissions` `task_submission_files` `grade_scales` `grade_groups` `gradebook_overrides`

### S11 · Practicar y Mi ruta
**Hecho el 21/12/2026.** Un nivel se domina con dos aciertos seguidos a la primera. No se practican los juegos, lo que califica el docente ni lo que está en un cuestionario. El avance se guarda por nivel en `skill_mastery`, así que `student_learning_paths` se quitó.
Práctica por tema en 5 niveles, segunda oportunidad con pista, errores por repasar y *Mi ruta* como camino visual.
- **Acepta:** *Mi ruta* y *Practicar* salen de la misma consulta y muestran lo mismo; al primer fallo llega la pista y no la respuesta; con 40 temas sigue siendo cómodo.
- **Tablas:** `student_learning_paths` `student_path_items` `skill_mastery` `error_notebook_entries` `daily_activity`

### S12 · Participar, video y clases en vivo
**Hecho el 21/12/2026.** Las encuestas se diseñaron: las anónimas no guardan quién respondió qué y muestran resultados desde 3 respuestas. El video no lleva pausas que cambien de camino ni cuenta para la nota. La clase no cuenta para el avance salvo que el docente lo marque, y su asistencia dice quién entró, no cuánto se quedó.
Foro, muro, elección, encuesta y glosario; video con preguntas; clase en vivo por enlace externo.
- **Acepta:** solo participan los matriculados; un voto por persona aunque se repita la petición; la respuesta de una pausa del video no llega al navegador; quien no está matriculado no recibe el enlace de la clase.
- **Tablas:** `forum_topics` `forum_posts` `forum_likes` `wall_posts` `wall_likes` `post_files` `choice_options` `choice_votes` `glossary_entries` `video_lessons` `video_checkpoints` `video_progress` `video_checkpoint_answers` `class_sessions` `class_session_joins`
- **Por diseñar:** encuestas

### S13 · Certificados, calendario, asistencia y paneles
**Hecho el 21/12/2026.** Se diseñaron los certificados y la asistencia. El certificado se descarga imprimiendo su página en PDF. Uno anulado sigue visible como anulado, sin el motivo. La asistencia la confirma el docente; la clase en vivo solo la sugiere. El administrador llega a *Calendario* y *Anuncios* desde su inicio, porque su menú es el de ALCANCE.
Certificado con código y página de verificación; calendario; asistencia por curso; anuncios y avisos dentro de la plataforma y por correo; inicio de cada rol; *Avance y riesgo*.
- **Acepta:** un curso terminado da un solo certificado; uno anulado dice que está anulado; una cifra y la lista que la explica coinciden; un docente solo ve a sus alumnos.
- **Tablas:** `calendar_events` `announcements` `notifications` `notification_preferences`
- **Por diseñar:** certificados y asistencia

### S14 · Salida a producción
**Hecho en parte el 21/12/2026.** Listo y ensayado en local: instalación de producción con HTTPS, respaldo cifrado y su restauración completa, avisos de fallas por correo, 300 alumnos a la vez sin errores, y revisión de seguridad con los fallos graves corregidos. Los administradores de cada institución entran con contraseña y código del teléfono. **Falta:** servidor, dominio, correo saliente, un destino de respaldos fuera del servidor, contenido inicial, y publicar los términos y la privacidad revisados por un abogado.
Servidor, dominio, correo saliente, respaldos, monitoreo, prueba de carga, revisión de seguridad, contenido inicial y textos legales.
- **Acepta:** se restaura un respaldo completo; 300 alumnos a la vez sin errores; sin fallos de seguridad graves abiertos; términos y privacidad publicados.

### S15 · Kinder, colegio y educación superior
**Hecho el 22/12/2026.** El personal de un kinder trabaja con el aspecto de colegio; el de kinder es para los niños.
Nivel de cada institución y, si hace falta, de cada curso; letras, colores, tamaños y formas de cada uno; *Ver como* en la vista previa de una pregunta.
- **Acepta:** los tres se leen en claro y en oscuro con cualquier color de institución; al entrar a un curso con otro nivel cambia el aspecto y al salir vuelve.
- **Columnas:** `tenant_settings.level` `courses.level`

### S16 · Editor visual de láminas
**Hecho el 22/12/2026.** Con 60 dibujos y 6 fondos propios. La lámina es un tipo de pregunta más: sirve en actividades, práctica y cuestionarios.
Plantillas, dibujos, textos, fotos de la biblioteca y fondos; mover, agrandar, girar, duplicar y deshacer; responder tocando o arrastrando; escuchar la indicación.
- **Acepta:** se arma y se responde desde un teléfono de 360 px y solo con el teclado; lo que recibe el alumno no dice cuál es la correcta.

### S17 · Pantalla de kinder
**Hecho el 22/12/2026.** La voz es la del equipo: sin una voz en español instalada, no se oye.
Mundos en vez de listas, voz, estrellas e ingreso tocando un dibujo; sin foros ni enlaces externos.
- **Ingreso:** la docente muestra un código de 10 minutos; cada equipo que lo escanea queda autorizado hasta el fin del día, o hasta que ella cierre el ingreso. Solo entran niños con la autorización de su familia.
- **Acepta:** un niño entra, juega y sale sin leer ni escribir; con el ingreso por dibujo solo se llega a los juegos; un curso de kinder no se publica con algo que lleve afuera; las estrellas ganadas no se pierden.
- **Columnas:** `courses.drawing` `courses.world` `group_members.drawing` `classroom_doors`

### S18 · Portadas y láminas de contenido
**Hecho el 22/12/2026.** El mismo editor para la portada de un curso y para láminas que solo se miran.
La portada es el doble de ancha que alta y se ve al publicar; sin ella queda el color con la inicial. Un elemento «Láminas» lleva de 1 a 30, cada una con un texto opcional debajo. Sirve también en kinder, donde se leen en voz alta.
- **Acepta:** se arman desde un teléfono de 360 px y solo con el teclado; un problema al guardar abre la lámina que lo tiene; una foto usada en un curso no se puede borrar de la biblioteca; ninguna lámina se toca ni se califica.
- **Columnas:** `courses.cover`

## Igualar el prototipo completo
Pedido el 22/12/2026. El orden de los bloques está en `ALCANCE.md`; aquí se detalla el que está en curso.

### S19 · Insignias, puntos, retos e historial
**Hecho el 22/12/2026.** Todo en una sola opción del menú, *Retos e insignias*. En un reto hay una sola oportunidad por pregunta, y no cambia lo que el alumno domina ni sus notas. Las insignias de un curso las crea quien lo dicta; las de toda la institución, el administrador.
Insignias que se entregan solas al cumplir una condición, retos con meta y premio, puntos que muestran el avance e historial de las prácticas.
- **Acepta:** un reto logrado tres veces paga una sola vez; con tiempo, manda el reloj del servidor; borrar un reto o una insignia conserva lo ganado; los puntos no bajan al fallar después.

### S20 · Simulacros
**Hecho el 22/12/2026.** Se arma desde una plantilla, para todos los alumnos o para los de un curso. Las preguntas salen al azar por tema y nivel, o elegidas una por una. El alumno ve solo su puesto, nunca los nombres ni puntajes de otros. Con intentos, las áreas ya no cambian: se duplica. Quedan para después los exámenes oficiales con el reglamento de cada universidad, que necesitan su fuente, y vender un simulacro (bloque de ventas).
Exámenes de práctica por áreas, con tiempo, puntaje a favor y en contra, resultado por área y puesto.
- **Acepta:** 2 aciertos de 4 puntos, 3 errores de 0.25 y 1 en blanco dan 7.25; no se publica con un área sin preguntas suficientes, y dice cuál; al acabarse el tiempo entrega el servidor.

### S21 · Importar preguntas
**Hecho el 22/12/2026.** Primero dice qué trae el archivo, qué no y por qué; recién entonces se acepta. Trae nueve tipos de Moodle y diez de la plantilla de Excel. Si se sube otra vez, no repite. Los borradores revisados se publican juntos. No trae imágenes ni fórmulas de Moodle: lo avisa en cada pregunta. Tampoco lee Word.
Desde Moodle XML, CSV y Excel. Todo entra como borrador y una fila dañada no detiene a las demás.

### S22 · Los 17 tipos que faltan
**Hecho el 22/12/2026.** Son dos grupos nuevos, «Cálculo e ingeniería» (12) y «Salud» (3), y dos tipos más en «Matemática y ciencias». Todos tienen formulario, ejemplo y corrección en el servidor, y se responden también sin arrastrar. El trazo del corazón y su sonido los genera la plataforma: sirven para aprender lo básico y no salen de pacientes. Las vigas son solo las apoyadas en sus dos extremos con cargas en un punto.
Los de una sola especialidad que el alcance anterior dejó fuera.

## Bloque 2: familias y gestión
Sale del prototipo completo, en seis paquetes: **S23** portal de familias, **S24** comunicados, mensajes y agenda del día, **S25** horarios y sedes, **S26** roles, permisos y auditoría, **S27** soporte y reclamaciones, y **S28** plantillas por tipo de institución.

### S23 · Portal de familias
**Hecho el 23/12/2026.** Una familia entra con su cuenta y mira a sus hijos: notas, avance, asistencia, tareas por entregar y anuncios. No puede cambiar nada. El administrador crea la cuenta en *Alumnos › Familias*, agrega a sus alumnos y confirma el parentesco; sin confirmar no se ve nada, y al quitarlo se deja de ver en el momento. Un hijo puede tener varias familias y una familia, varios hijos.
Quedan fuera: cargar familias desde una lista, y usar el mismo correo para ser docente y apoderado en la misma institución.

### S24 · Comunicados, mensajes y agenda del día
**Hecho el 23/12/2026.**
- **Anuncios con confirmación:** se escribe a las familias de un curso o de toda la institución y se pide que confirmen. Quien escribió ve cuántas confirmaron y quién falta, y puede enviar un recordatorio al día.
- **Mensajes:** la familia habla con los docentes de su hijo y con la institución, siempre sobre un alumno. Lo que hablan una familia y un docente solo lo leen ellos.
- **Faltas:** la familia manda el motivo y el docente lo acepta o no. Mientras tanto sigue siendo una falta.
- **Kinder:** la agenda del día (comió, descansó, ánimo y una nota), los avances por área sin notas numéricas, y avisos cortos que se le leen al niño en voz alta.

Quedan fuera: el límite de tiempo de juego en casa y asignar juegos distintos a cada niño.

### S25 · Horarios y sedes
**Hecho el 23/12/2026.** El administrador arma la semana de cada docente y el docente puede cambiar la suya. Un bloque es de un curso o de otra cosa, como una reunión, y puede llevar sede y aula. No se guarda si el docente ya está ocupado a esa hora o si el aula la usa otro. Los alumnos y sus familias ven el horario de sus cursos, y todos ven en el inicio lo que toca hoy. Las sedes tienen dirección, responsable y cuántas personas entran; una cerrada no se elige para horarios nuevos.

Quedan fuera: horarios que cambian de una semana a otra y separar alumnos o cursos por sede.

### S26 · Roles, permisos y auditoría
**Hecho el 23/12/2026.** Cada rol del personal es de un tipo, docente o administrador, y tiene hasta 18 permisos que se marcan o se quitan. La institución puede limitar el rol «Docente» y crear otros, como «Auxiliar» o «Secretaría». El servidor comprueba el permiso en cada ruta, y las pantallas dejan de mostrar lo que ese rol no puede hacer. El rol «Administrador» siempre puede todo, nadie cambia su propio rol y solo quien da roles llega a las cuentas de administradores.

La auditoría cuenta con frases quién hizo qué, y se busca por persona, por tema y por día. Nadie puede cambiarla ni borrarla.

Quedan fuera: dar un permiso solo en algunos cursos y tener dos roles a la vez.

### S27 · Soporte y reclamaciones
**Hecho el 23/12/2026.**
- **Ayuda:** cada persona la abre arriba, junto a los avisos. Trae las preguntas frecuentes de su tipo de cuenta y sus consultas. Alumnos, docentes y familias le preguntan a su institución; el administrador, al equipo de NexoSkill.
- **Soporte:** la institución responde, pone prioridad y cierra. Quien preguntó recibe un aviso y puede seguir escribiendo. El equipo de NexoSkill atiende las de las instituciones en `/admin`, y no puede leer las que se hacen dentro de cada una.
- **Libro de Reclamaciones:** cada institución tiene el suyo en `/libro-de-reclamaciones`, enlazado en el ingreso, y NexoSkill el propio en el sitio principal. Se escribe sin cuenta. Cada hoja lleva un número por año y una fecha límite de 15 días hábiles, y llega una copia por correo. Se responde una sola vez, y ni la hoja ni la respuesta se pueden cambiar o borrar.

Quedan fuera: adjuntar archivos a una consulta y descontar feriados del plazo. Falta que un abogado revise la hoja: no muestra el RUC ni la razón social, porque la plataforma no los guarda.

### S28 · Plantillas por tipo de institución
**Hecho el 23/12/2026.** Cada tipo (kinder, primaria, colegio, instituto o universidad, empresa) trae sus palabras, sus opciones y el inicio del alumno. Una empresa, por ejemplo, dice «colaboradores» e «instructores», y no muestra retos, familias ni horarios. En *Inicio › Plantilla* el administrador cambia:
- **Las palabras** de los menús y los títulos.
- **Nueve opciones** que se encienden o se apagan. Apagar una solo la quita de la vista: no borra nada, y un aviso anterior todavía la abre.
- **El inicio del alumno:** qué partes ve y en qué orden.

Al cambiar de tipo se empieza con la plantilla del nuevo. A las instituciones que ya existían no se les apaga nada.

Quedan fuera: las plantillas de academia y de centro de capacitación, que venden cursos y se hicieron en S34; entrar con Google o Moodle, que va con el 4; y cambiar las palabras dentro de cada texto y de los correos.

## Bloque 3: ventas y pagos
Sale del prototipo completo, en seis paquetes: **S29** catálogo y ventas con pagos que la institución confirma, **S30** cupones, paquetes de cursos y cuotas, **S31** prospectos, web de ventas y blog, **S32** comprobantes electrónicos, **S33** pago en línea, y **S34** plantillas de academia y centro de capacitación, que se adelantó porque no espera a nadie.

S32 espera una decisión: quién emite los comprobantes ante SUNAT. La pasarela de S33 es Culqi.

### S29 · Catálogo y ventas
**Hecho el 23/12/2026.** La institución vende sus cursos y cobra por sus propios medios: Yape, Plin, transferencia, depósito, efectivo o tarjeta.
- **Se enciende en *Inicio › Plantilla*.** Viene apagado en todos los tipos, y en kinder no se puede encender: un niño nunca ve precios.
- **El alumno** ve *Comprar cursos*, crea su orden, lee cómo pagar y avisa su número de operación. En *Mis compras* sigue cada orden.
- **La institución**, en *Inicio › Ventas*, confirma el pago o dice por qué no lo aceptó. Solo al confirmar, el alumno entra al curso. También registra lo que cobró en persona, busca, y ve lo cobrado en 30 días.
- **Anular** una venta pagada saca al alumno del curso y guarda su avance. Quien ya estaba por otro motivo se queda. El dinero se devuelve por fuera.
- **Reglas:** el precio lo pone el servidor; cambiarlo no toca las órdenes hechas; una misma operación no paga dos órdenes; una venta no se borra ni cambia de monto.
- **Quién ve montos:** quien compró y los administradores con el permiso *Vender cursos y confirmar pagos*. Un docente, una familia y el equipo de NexoSkill, no.

Quedan fuera: adjuntar la foto de la constancia, vender varios cursos en una orden y comprar sin tener cuenta (van con S30 y S31), y que la familia compre por su hijo.

### S30 · Cupones, paquetes y cuotas
**Hecho el 23/12/2026.**
- **Paquetes:** varios cursos a un solo precio. Al confirmar el pago, quien compra entra a todos. Si se anula, sale solo de los que le dio esa compra.
- **Cupones:** porcentaje de descuento, para todo o para un curso, con fechas y límite de usos. Una compra anulada devuelve el uso, y dos personas a la vez no pasan el límite.
- **Cuotas:** hasta 12, una por mes. Se entra con la primera. Cada cuota se avisa y se confirma como cualquier pago; lo que sobra del reparto va en la última.
- **Avisos:** uno 3 días antes de que venza y otro cuando ya venció, cada día a las 9:00.
- **Cuota vencida:** la institución elige si no se corta nada (así empieza), si conserva lo que terminó o si el curso entero espera. Hay 3 días de gracia, un pago avisado no cuenta como deuda y un examen que ya empezó se termina. En kinder, primaria y colegio nunca se corta.

Quedan fuera: un cupón solo para un paquete, cuotas con fechas a elección y con interés, y adjuntar la foto de la constancia.

### S31 · Prospectos, web de ventas y blog
**Hecho el 23/12/2026.**
- **Página de cursos de cada institución**, en `/cursos-y-precios`: cualquiera la abre sin cuenta, ve cursos y paquetes con su precio y pide información. Viene cerrada; se publica en *Ventas › Página de cursos*, con presentación y WhatsApp. Si la institución deja de vender, se cierra sola.
- **Prospectos de la institución**, en *Ventas › Prospectos*: llegan de esa página o se agregan a mano. Cada uno tiene etapa, próxima acción con fecha, notas e historial. A quien toca escribir primero sale primero. Al llegar uno, la administración recibe un aviso.
- **Portada de NexoSkill:** planes, preguntas frecuentes, opiniones y el formulario *Pide una demostración*. Cada parte aparece solo si el equipo la escribe: no se inventan precios ni opiniones.
- **Prospectos de NexoSkill y blog**, en el panel del equipo. Un artículo puede quedar en borrador, programado o publicado, con vista previa e imagen.
- **Datos personales:** nadie escribe sin aceptar que usen sus datos, y se borran del todo cuando lo piden. Una institución no ve los prospectos de otra, ni NexoSkill los de ninguna.

Quedan fuera: exportar los prospectos a Excel, comprar desde la página sin cuenta, la portada propia de cada curso en la página pública (sus imágenes piden una cuenta), y que un artículo compartido por WhatsApp muestre su imagen.

### S33 · Pago en línea con Culqi
**Hecho el 23/12/2026.** Falta un cobro con una cuenta de Culqi: hasta ahora se probó con respuestas simuladas, según su documentación, y con su formulario verdadero.
- **Cada institución conecta su propia cuenta** en *Ventas › Precios y cómo pagar*. El dinero va directo a ella: NexoSkill no lo toca. La llave privada se guarda cifrada y no se vuelve a mostrar, ni a quien la escribió.
- **El alumno** paga con tarjeta o Yape en *Mis compras* y entra al curso en el momento. También sirve para cada cuota. Pagar por fuera y avisar sigue como antes.
- **La tarjeta nunca pasa por NexoSkill:** se escribe en el formulario de Culqi. Si el banco quiere comprobar quién paga, lo hace ahí mismo.
- **Llaves de prueba:** sirven para hacer un pago de prueba y comprobar la conexión. Con ellas ningún alumno puede pagar, para que nadie entre con una tarjeta de mentira.
- **No se cobra dos veces.** Si se corta la respuesta, la orden espera y la plataforma le pregunta a Culqi cada 5 minutos. A los 15 minutos, si no se cobró, se puede pagar otra vez.
- **Límites:** de S/ 3 a S/ 9,999 por pago, y hasta 6 intentos por minuto y 20 por hora por persona.

Quedan fuera: devolver el dinero desde la plataforma (se hace en el CulqiPanel), PagoEfectivo y Cuotéalo, guardar la tarjeta para la cuota siguiente, y enterarse de una devolución o un reclamo hecho en Culqi.

### S34 · Academia y centro de capacitación
**Hecho el 23/12/2026.** Dos tipos de institución más, los que venden cursos. Con ellos ya son siete.
- **Empiezan vendiendo:** la venta viene encendida, y *Crea tu sitio* termina en crear los cursos y ponerles precio.
- **Sus palabras:** la academia dice «estudiantes» y «docentes»; el centro, «participantes» e «instructores».
- **Su aspecto:** cada uno con sus colores, su dibujo en el ingreso y su mensaje.
- **El inicio del alumno** suma *Cursos por descubrir*, con lo que todavía no lleva y su precio. Quien no está en ningún curso va directo al catálogo. Las demás instituciones que venden pueden agregar esa parte en *Plantilla*.
- **Una cuota vencida** puede dejar el curso en espera, si la institución lo elige.
- El tipo «Empresa o capacitación» ahora se llama «Empresa»: es para el personal propio.

Quedan fuera: planes por mes con cupos, el primer nivel gratis, crear la cuenta uno mismo, las rutas que propone la academia, e inscribir juntos a los trabajadores de una empresa cliente.

## Aspecto
**Primera parte hecha el 23/12/2026:** la portada de NexoSkill y el inicio del alumno.
- **Portada:** el visitante resuelve un ejercicio de Matemática, Lenguaje o Kinder y ve cómo se corrige. La institución se busca ahí mismo.
- **Inicio del alumno:** la fecha, su horario junto a lo que sigue, sus cursos como cuadernos en una repisa y lo que tiene fecha. Si está en clase, le ofrece seguir ese curso. Respeta el orden que puso la institución.
- **En todas las pantallas:** letra nueva, menú sin íconos y, en colegio, esquinas casi rectas.

**Segunda parte hecha el mismo día:** cursos, práctica y docente.
- **Cursos:** la lista es de renglones con su cuaderno. Dentro del curso, las secciones van a un lado y lo que sigue queda señalado.
- **Al responder:** el lapicero rojo pone el visto o la equis en la pregunta y en su número, y escribe el resultado, la nota y el comentario del docente. A los niños de kinder no se les tacha nada.
- **Notas:** el promedio que no aprueba va encerrado, para el alumno y en el registro del docente. En el registro, también cada nota.
- **Docente:** su inicio muestra el horario junto a las entregas que esperan nota. Al calificar, el trabajo queda a un lado y la nota al otro.

**Tercera parte hecha el mismo día:** armado de cursos, banco de preguntas y administrador.
- **Inicio del administrador:** primero lo que espera respuesta, contado: alumnos por llamar, pagos por confirmar, consultas y reclamos. Después, lo que puede cambiar, en tres asuntos.
- **Armar un curso:** se ve con la misma forma que verá el alumno, con las secciones a un lado. Tocar un renglón lo abre para editarlo.
- **Banco de preguntas:** renglones con el nivel y el estado en su propia columna. Lo que está en borrador resalta.
- **En todas esas pantallas:** pestañas subrayadas en una sola fila, que en el teléfono se desliza, y listas en vez de tarjetas. El blog también.

## Lo que no hace programación
- **Contenido:** preguntas y cursos iniciales, con permiso de uso y revisados por un docente de la materia.
- **Cuentas y dominio:** servidor, dominio con acceso a su DNS y correo saliente.
- **Textos legales:** términos, privacidad y autorización de menores, revisados por un abogado.

## Lo que asumí
- **Cobro a las instituciones:** se arregla fuera de la plataforma. Suspender y reactivar es manual.
- **Dirección:** cada institución usa un subdominio de NexoSkill. El dominio propio queda fuera por ahora.
- **Una persona en dos instituciones** tiene una cuenta en cada una.

Todavía no hay una estimación de tiempo ni de costo. Conviene hacerla al terminar S06, cuando se sepa cuánto toma cada tipo de actividad.
