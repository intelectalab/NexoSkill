# NexoSkill · Campus Virtual v21

**NexoSkill es un campus virtual completo, como Moodle, con actividades más interactivas.** El motor de preguntas, los exámenes y la práctica viven dentro de los cursos; ya no son un producto aparte.

Prototipo: *Ver como alumno*, *docente* y *administrador*. Código: `prototipo/fuente/campus.js`, `campus2.js`, `curso.js` y `video.js`.

> **Qué va dentro del curso, qué va fuera, las pestañas y los menús: `docs/23`.** Este documento explica las reglas de cada pieza.

## 1. Comparación con Moodle y origen de cada pieza

| En Moodle | En NexoSkill | De dónde sale |
|---|---|---|
| Cursos, secciones, recursos | Igual | `Courses`, reutilizado |
| Archivo, página, URL | `DOCUMENT`, `TEXT`, `LINK` | Reutilizado |
| Video (URL) y H5P Interactive Video | Video interactivo desde YouTube, Vimeo, Bunny o archivo | Nuevo editor, `docs/20` |
| Etiqueta, carpeta, libro | Texto, Carpeta, Libro; y Audio | **Nuevo**, `docs/27` §2 |
| Elección, glosario | Igual, con cupos y revisión | **Nuevo**, `docs/27` §2 |
| Tablero (*Board*) | Muro para compartir | **Nuevo**, `docs/27` §3 |
| SCORM 1.2 y 2004 | Igual | `Academic`, reutilizado |
| Cuestionario | Evaluación, con los parámetros de Moodle | Motor nuevo, `docs/09` |
| Tarea | Tarea en base 10, base 20 o letras | Reutilizado y ampliado, `docs/17` |
| Encuesta | Igual | Reutilizado |
| Banco de preguntas del curso y del sitio | Banco del curso y banco general; 62 tipos, con variables e IA | Motor nuevo, `docs/10`, `docs/13`, `docs/15` |
| H5P | Actividad interactiva propia | Motor nuevo. Sin H5P |
| — | Práctica por niveles N1 a N5 | Motor nuevo |
| Foro | Foro del curso | **Nuevo** |
| Restricciones de acceso | Condiciones | **Nuevo**. El modo secuencial (`courses.sequential`) ya existe |
| Finalización de actividad | Regla de finalización | **Nuevo** sobre `enrollment_progress` |
| Libro y categorías de calificación | Pesos por evaluación o por grupos, sustitutorio, escala, cambio con motivo | Reutilizado; **nuevos** los grupos y el cambio a mano |
| Usuarios, cohortes, carga CSV | Usuarios, secciones, importador | Reutilizado |
| Grupos del curso | Grupos del curso | **Nuevo**, `course_teams` (`docs/23`) |
| Roles y capacidades | Roles y permisos | `PermissionCatalog`, reutilizado |
| Métodos de matriculación | Manual, lista, grupo, libre con clave, por pago, desde Moodle | Reutilizado; **nuevos** grupo y clave |
| Insignias del sitio y del curso | Insignias automáticas, generales o de un curso | Tablas propias; **nuevo** el diseñador |
| Certificado personalizado | Plantilla, código, verificación y elemento dentro del curso | `Certificates`, reutilizado |
| Informes | Avance, riesgo y dónde se detiene el grupo | `Reports`, reutilizado y ampliado |
| Anuncios | Igual | `course_announcements`, reutilizado |

**No se incluye por ahora:** wiki, taller con evaluación entre pares, base de datos y mensajería privada. Si un cliente los exige, se cotizan aparte. No los prometas en la web.

> **La calificación por competencias salió de esta lista el 17/12/2026.** La Educación Básica peruana la exige: la escala literal AD, A, B y C califica competencias, no cursos, y el SIAGIE la pide así. La construye **P45**, solo para las plantillas `KINDER` y `SCHOOL` (`docs/28` §4.8). Academias, universidades, centros y empresas siguen con la escala numérica de `docs/17`, sin cambios.

## 2. La pantalla del curso
Secciones plegables, con un índice al lado. Una sola vista, igual para todos.

Cada actividad dice su tipo, si está terminada y, si está cerrada, **por qué y qué hacer para abrirla**.

### Edición
«Modo edición» muestra las secciones con sus controles. Se agrega con el selector «Añadir actividad o recurso» o arrastrando archivos a la sección: un `.zip` con manifiesto se vuelve SCORM; lo demás, archivo. Todo lo que se arrastra tiene también botones de subir y bajar.

**Los cambios se guardan en borrador.** El alumno lee `course_versions.snapshot`. Al publicar, la versión debe incluir `course_item_rules`, sus condiciones y `settings_json`. Si faltan ahí, el alumno no verá las condiciones.

## 3. Condiciones y finalización
`course_item_rules`: una fila por recurso o actividad. Sin fila, el elemento es visible, opcional y sin condiciones.

| `completion_rule` | Termina cuando | Se usa en |
|---|---|---|
| `VIEW` | Lo abre | Enlace, archivo |
| `MANUAL` | Toca «Marcar como terminada» | Página, archivo |
| `WATCH` | Vio el video y respondió sus preguntas | Video |
| `SUBMIT` | Envía | Tarea, encuesta, actividad interactiva, cuestionario |
| `POST` | Publica un mensaje | Foro |
| `PASS` | Llega a `min_percent` o, si está vacío, a la nota de aprobar | Cuestionario, SCORM, práctica |

- **Se abre después de:** `course_item_prerequisites`. Admite varias; deben cumplirse todas. La base rechaza un círculo.
- **Se abre desde / hasta:** fechas. El servidor las aplica también al pedir el contenido por la API, no solo en la pantalla.
- **Avance** = obligatorias terminadas ÷ obligatorias visibles.
- **Curso terminado** = todas las obligatorias y, si el curso lo pide, el promedio mínimo (`courses.passing_percent`). Emite el certificado **una sola vez**: usa `certificates`, que ya existe.
- Cambiar una regla no quita lo que un alumno ya terminó.

## 4. Foro
Tablas `forum_topics`, `forum_posts`, `forum_likes`. La base deja leer y escribir **solo a los matriculados activos de ese curso y al personal**.
- Solo el docente fija, cierra u oculta. Ocultar no borra.
- Texto simple, 5,000 caracteres, enlaces sin vista previa. Cada tema admite hasta 10 archivos, salvo que el docente lo apague (`docs/27` §3). Límite: 10 mensajes por minuto.
- El autor edita durante 30 minutos; después queda la marca «editado».
- En cursos con menores: moderación activada y sin mensajes privados. **El modo infantil no tiene foros;** su muro siempre espera la revisión de la maestra.

## 5. Calificaciones
Cada curso tiene una pestaña **Calificaciones**. El docente elige cómo se reparte la nota final:

| Modo | `courses.grading_mode` | Ejemplo |
|---|---|---|
| Un peso por evaluación | `SINGLE` | 20% Práctica 1 + 20% Práctica 2 + 60% Examen final |
| Por grupos | `GROUPED` | 40% Prácticas + 60% Exámenes; y dentro de Prácticas, 30% y 70% |

- Tienen peso: cuestionarios, tareas, SCORM y videos con nota. Es `course_activities.weight`, que ya existe. Los grupos son `grade_groups`.
- **El examen y su Tarea son dos notas separadas**, cada una con su peso. La Tarea empieza en 0: no cuenta hasta que el docente lo decida.
- **Si los pesos no suman 100**, se reparten en proporción y la pantalla lo avisa, con un botón para ajustar. No se bloquea.
- Peso 0: la nota se muestra y no cuenta.
- **Sustitutorio** (`is_substitute`): no tiene peso y solo cuenta si su nota es mejor. Qué reemplaza se configura:

| Regla | Qué hace |
|---|---|
| `LOWEST` (de partida) | Reemplaza la nota más baja, ya puesta, de su grupo |
| `FIXED` | Reemplaza la evaluación que se elige en cada sustitutorio (`replaces_activity_id`), también si el alumno no la rindió. Sin elegir, no cuenta y la pantalla lo avisa |

  **Quién la define:** el administrador pone la regla de la institución en *Institución → Calificaciones*. Con «Cada docente puede cambiarla en su curso» encendido, el docente elige otra en la pestaña Calificaciones. Apagado, todos los cursos usan la de la institución y el docente la ve sin poder cambiarla. Lee siempre `app.substitute_rule(curso)`, nunca la columna del curso. Un curso cerrado conserva la nota con que cerró.
- **Quitar las más bajas** (`drop_lowest`): por grupo. Siempre queda al menos una.
- **Lo pendiente** (`pending_as`): no cuenta todavía, o vale cero. Al cerrar el curso y para el certificado, **siempre vale cero**. Si falta calificar una entrega, el certificado espera.
- **Redondeo** (`round_final`): 10.5 sube a 11. Se aplica una sola vez, a la nota final.

**El alumno ve** cuánto vale cada evaluación, su promedio hasta hoy, cuánto necesita en lo que falta para aprobar y un simulador. Si le aplicaron el sustitutorio o se quitó una nota, lo dice en esa fila.

**Cálculo:** `referencia/CourseGrade.php`, probado y comparado con el prototipo en 4,000 cursos al azar, con las dos reglas del sustitutorio. Reemplaza a `GradebookService::finalPercent`, que hoy siempre cuenta lo pendiente como cero; el resto de ese servicio se conserva.

**Cambiar los pesos con notas puestas** pide confirmar y muestra a cuántos alumnos les cambia el resultado. Queda en la auditoría. No modifica certificados ya emitidos.

### Escala e historial
- La escala es la del curso (`courses.grade_scale_id`) y, si no tiene, la de la institución. Solo `GradingScale` la convierte.
- **Cambiar una nota a mano** inserta en `gradebook_overrides` y exige un motivo. Vale la última fila; `percent` vacío vuelve a la original. La tabla no se edita ni se borra.
- El alumno ve la nota vigente. Su historial solo lo ve el personal.
- La exportación incluye la fila de pesos y neutraliza celdas que empiezan con `=`, `+`, `-` o `@`: Excel las ejecutaría como fórmula.

## 6. Personas, roles y matrículas
- **Usuarios:** alta, edición, suspensión y carga de lista. Antes de importar se revisa fila por fila y se agregan solo las correctas. Siempre queda al menos un administrador activo.
- **Roles:** Administrador (no se edita), Coordinador, Docente, Alumno, Apoderado, Soporte y Ventas. Se crean roles propios copiando uno. Usa `PermissionCatalog` y agrega estos permisos: `forums.moderate`, `gradebook.override`, `badges.manage`, `blog.manage`, `site.manage`.
- Un permiso apagado se comprueba **en el servidor**. Ocultar el botón no basta.

| Inscripción | Cómo |
|---|---|
| Manual, varias o lista | Ya existe |
| Por grupo | `course_groups`: entrar al grupo inscribe; salir no retira, avisa |
| Libre | `courses.self_enroll` |
| Libre con clave | `course_enroll_keys`: se guarda cifrada y en tabla aparte. 5 intentos por minuto |
| Al comprar | Ya existe; solo con pago confirmado |
| Desde Moodle | `docs/12` |

## 7. Insignias y certificados
- `badges.rule_json` admite: `forum_posts`, `confident_answers`, `assessment_percent`, `tasks_submitted`, `courses_completed`. Cada uno con `min`. Con `badges.course_id`, cuentan solo lo hecho en ese curso.
- Se otorgan en el servidor al cerrar cada evento y se insertan con `ON CONFLICT DO NOTHING`. Pausar una insignia no la quita a quien ya la tiene.
- El certificado usa las plantillas reutilizadas. **El QR lleva a la página de verificación**; en el prototipo es un recuadro. Un certificado anulado se sigue encontrando y dice que está anulado.

## 8. Reportes
1. **Hasta dónde llega el grupo:** porcentaje que terminó cada actividad, en orden, y dónde se produce la mayor caída.
2. **A quién llamar primero:** más de 10 días sin entrar, avance menor a 35% o promedio desaprobado. Son valores iniciales, configurables. Describen actividad; **no predicen** quién va a desaprobar.
3. Últimos movimientos y exportación.

Un docente ve solo sus cursos.

## 9. SCORM
Ya funciona en el módulo reutilizado: valida el manifiesto, guarda el avance y retoma donde se quedó.

**Mejora de seguridad al reutilizarlo:** hoy el paquete se abre desde el mismo sitio que la plataforma. Un paquete trae código propio, así que uno malicioso podría actuar con la sesión de quien lo abre. Sírvelo desde **otro dominio**, en un marco aislado, con `postMessage` y origen comprobado. Si cambias esto, llévalo también a Capacita360. Se siguen rechazando las rutas con `..`.

El puntaje de un SCORM lo informa el navegador: **un alumno con conocimientos puede alterarlo**. No lo uses como nota de un examen importante.

## 10. Pruebas de aceptación
1. Un docente arma un curso con los 13 tipos de elemento en menos de 20 minutos.
2. Una actividad con condición no se abre ni pidiéndola directo a la API.
3. A exige B y B exige A: se rechaza.
4. Quien se retira de un curso deja de ver su foro. Otro alumno del mismo instituto, no matriculado, nunca lo vio.
5. Terminar el curso emite un certificado aunque lleguen 10 peticiones a la vez.
6. Cambiar una nota sin motivo se rechaza; el historial muestra quién, cuándo y por qué.
7. Una lista de 1,000 personas con 20 errores agrega 980 y muestra los 20 con su motivo.
8. Apagar «Usar el banco de preguntas» en el rol Docente responde `403` en la API.
9. Un paquete sin manifiesto, dañado o que no es `.zip` se rechaza con un mensaje claro.
10. Todo el campus funciona a 360 px y solo con teclado.
11. `CourseGrade` da el mismo resultado que el prototipo en los casos de `referencia/`.
12. Un sustitutorio peor que todas las notas no cambia el promedio.
13. Al apagar el permiso del docente, sus cursos pasan a la regla de la institución, y `PUT /courses/{id}/grading` con `substitute_rule` responde `403`.
