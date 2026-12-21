# NexoSkill · El Curso como Centro y Navegación Simple v21

**Regla:** todo lo que es de un curso se hace **dentro del curso**. Afuera queda solo lo que sirve para toda la institución. Es la estructura de Moodle, con menos pasos.

Este documento manda sobre la navegación. Si `docs/18`, `docs/21` o `docs/22` dicen otra cosa sobre menús o pestañas, vale este.

Prototipo: entra como docente → *Mis cursos* → abre un curso. Código: `prototipo/fuente/curso.js` (curso, bancos, certificados) y `plant.js` (menús).

## 1. Qué va dentro y qué va fuera

| | Dentro del curso | Fuera, general |
|---|---|---|
| Contenido | Secciones, recursos y actividades | Lista de cursos por categoría |
| Evaluaciones | Cuestionarios y tareas del curso | *Por calificar*: lo pendiente de todos sus cursos |
| Notas | Libro, pesos y reglas | *Calificaciones* del alumno, por curso |
| Personas | Inscritos, grupos, formas de inscribirse | Usuarios, roles, secciones de la institución |
| Preguntas | **Banco del curso** | **Banco general** |
| Asistencia | Clases en vivo y quién estuvo | Calendario y horarios |
| Certificado | Cuál se entrega y con qué condición | Plantillas (administrador) · ***Mis certificados*** (alumno) |
| Insignias | Las de ese curso | Las de todo el campus |
| Informes | Avance y riesgo del curso | Comparación entre cursos |

## 2. Pestañas del curso

| Quién | Pestañas |
|---|---|
| **Docente y administrador** | Contenido · Evaluaciones · Calificaciones · Participantes · Banco · Asistencia · Certificado · Informes · Ajustes |
| **Alumno** | Contenido · Mis notas · Participantes · Certificado (solo si el curso lo entrega) |

- **Contenido** es una lista por secciones con un índice al lado. Si el curso es de autoaprendizaje, cada sección es una **caja** con su avance, su precio o lo que falta para abrirla (`docs/25` §1).
- *Modo edición* está en la cabecera y solo cambia Contenido.
- Cada pestaña tiene su dirección: `/cursos/{id}/evaluaciones`. El botón *atrás* del navegador funciona y un enlace abre la pestaña exacta.
- A 360 px las pestañas se desplazan de lado y la elegida queda a la vista.
- Una pestaña sin permiso o con su módulo apagado no aparece, y su ruta responde `403`.

### Evaluaciones
Una tabla con todo lo que lleva nota: sección, cierre, entregas, peso y qué hacer (calificar, vigilar, ver resultados, editar).
- **Crear** aquí una tarea o un cuestionario lo agrega al final del contenido. Desde una sección, queda en esa sección.
- Se crea para **todo el curso**. Se puede limitar a una sección de la institución.
- Publicarla la muestra; guardarla como borrador la deja oculta. Cancelar no deja nada a medias.
- Al terminar se vuelve al curso, a la misma pestaña.
- *+ Crear → Evaluación* pregunta primero **en qué curso**. Los simulacros son la única evaluación sin curso (`course_activity_id` vacío) y tienen su propio menú: `docs/25` §3.

### Participantes
*Grupos* divide un curso en equipos (`course_teams`): una persona está en un solo grupo por curso. No los confundas con `groups`, que es el grado o la sección de la institución e inscribe automáticamente (`course_groups`).

## 3. Los dos bancos de preguntas

| | Banco del curso | Banco general |
|---|---|---|
| Dónde | Pestaña *Banco* | Menú |
| En la base | `question_banks.course_id` con el curso | `course_id` vacío |
| Quién lo usa | Solo ese curso | Cualquier curso |
| Cómo se llena | Crear, con IA, importar, o traer del general | Crear, con IA, importar |

- Se crea solo, la primera vez que hace falta. Un curso tiene uno.
- **Traer del general** no copia: guarda una referencia en `course_bank_questions`. Si la pregunta se corrige, se corrige en todos. Quitarla del curso no la borra.
- **Pasar al general** mueve la pregunta: cambia su tema (`questions.skill_id`) a uno de un banco general y deja la referencia en el curso, en una transacción.
- Al crear una pregunta, la pantalla dice en cuál banco se guarda y deja cambiarlo.
- Una pregunta en uso no se elimina: se dice en qué cuestionario está. Un cuestionario con intentos no se modifica.
- **La base lo garantiza:** una pregunta propia de un curso no entra en el cuestionario de otro, y quien no está en el curso no ve su banco.
- El catálogo público y la práctica libre listan solo bancos con `course_id` vacío.

## 4. Certificado
- Se configura en la pestaña *Certificado*: plantilla y promedio mínimo (`courses.issues_certificate`, `certificate_template_id`, `passing_percent`).
- Puede mostrarse **en el contenido**, como un elemento más: `course_activities.type = 'CERTIFICATE'`. Uno por curso, sin peso y nunca obligatorio; si lo fuera, nadie terminaría el curso. La base rechaza ambos casos.
- El alumno ve qué le falta («Terminar las 11 actividades obligatorias: 4 de 11»). Al cumplir, se emite solo, como ya se hacía.
- ***Mis certificados*** reúne los de todos sus cursos: descargar, comprobar y los que están en camino. Las insignias van aparte.

## 5. Cómo se aplica en cada institución

| Plantilla | El «curso» es | Qué cambia |
|---|---|---|
| Colegio, universidad, centro, empresa | El curso | Nada más |
| **Academia** | El curso que se vende | Cada `skill_products` tiene su curso (`course_id`): un tema por sección, con explicación y cinco niveles de práctica, prueba final y certificado. Lo que su plan no incluye se ve cerrado, con *Ver planes*. El nivel sale de `app.skill_level()` |
| **Jardín** | El curso, igual que en las demás, unido a un aula | El niño lo ve en *Mis clases*, con dibujos y voz (`docs/24` §6). Aparte, *Mis aulas* → aula: Asistencia · Agenda del día · Avances · Niños · Comunicados · Juegos |

Al crear un producto de la academia se crea su curso, oculto y sin precio activo, hasta que la academia lo pone a la venta. Cambiar el nombre en un lado lo cambia en el otro.

## 6. Menú corto

**Todos los días a la vista; lo demás, donde se usa.** Alumno y docente: una sola lista, sin grupos, con 10 opciones como máximo.

| Rol | Menú |
|---|---|
| **Alumno** | Inicio · Mis cursos · Calendario · Calificaciones · Practicar · Mis certificados · Anuncios |
| **Alumno de academia o centro** | Mi ruta · Mis cursos · Explorar cursos · Retos · Simulacros · Cuaderno de errores · Calendario · Mis avances · Mis certificados · Mi plan (en el centro, Mis compras) |
| **Docente** | Panel · Mis cursos · Por calificar · Banco general · Mis alumnos · Calendario · Anuncios · Avance del curso |
| **Maestra de jardín** | Hoy en el aula · Mis cursos · Mis aulas · Por calificar · Banco general · Calendario · Comunicados · Mensajes |
| **Familia** | Inicio · Avances · Asistencia · Tareas o juegos · Calendario · Comunicados · Mensajes · Pagos (si la institución cobra la pensión por aquí) |
| **Cliente**, en `nexoskill.com` | Mi aula virtual · Dirección y dominio · Plan y pagos · Créditos de IA · Soporte · Datos de la cuenta |
| **Administrador** | Panel · Calendario · Anuncios, y grupos que se abren al tocarlos: Académico, Personas, Comercial, Atención, Análisis, Configuración |

- En los grupos del administrador solo hay uno abierto: el de la pantalla actual. El grupo cerrado muestra la suma de sus pendientes.
- Perfil, insignias, pagos, horario y ayuda están en la foto de arriba a la derecha.
- *Practicar* reúne Practicar, Repasar errores y Mi historial. *Banco general* reúne crear, crear con IA y los 62 tipos.
- Una pantalla secundaria marca en el menú la opción de la que sale, y tiene un botón para volver.
- Los enlaces antiguos siguen funcionando.

## 7. Práctica sin metáforas
**Se quitaron las cuerdas, los nudos y la manta.** No los uses en dibujos, textos, íconos ni mensajes.

- Cada tema es una fila con cinco botones, del 1 al 5, y uno principal: *Empezar*, *Continuar* o *Repasar*. Un toque abre la práctica.

| Estado del nivel | Cómo se ve | Cuándo |
|---|---|---|
| Dominado | ✓ verde | Las dos últimas respuestas correctas y sin ayuda |
| En práctica | ↻ amarillo | Acertó una sola vez, o con ayuda |
| Por reforzar | ✗ rojo | Falló y todavía no acierta dos veces seguidas |
| Sin empezar | Solo el número | — |
| Cerrado | Candado | Falta plan o pago |

- El color nunca va solo: siempre con un signo y un texto para lectores de pantalla.
- Al terminar: «4 de 5 correctas», qué pasó y un botón.
- **No se pregunta «¿Qué tan seguro estás?».** Se quitó de la práctica porque confundía. Cada ejercicio tiene un solo botón: **Comprobar**. Está apagado mientras falte responder, con un texto que dice qué falta.
- *Con ayuda* = abrió *Ver la idea y un ejemplo* o una pista antes de comprobar (`submission_items.hints_used > 0`). El sistema lo sabe solo; no se le pregunta al alumno.
- Todo lo que falla va a *Repasar errores* y sale al acertar dos veces seguidas sin ayuda.
- La pregunta de seguridad solo existe en exámenes donde el docente elige «con certeza» (`docs/09`), porque ahí cambia el puntaje. Viene apagada y la pantalla explica cómo cuenta.
- En academias y centros la práctica tiene dos paneles y segunda oportunidad: `docs/27` §6.2.
- Las tarjetas de curso muestran un dibujo del tema, no un adorno.
- El código del prototipo conserva algunos nombres internos antiguos (`quipu`, `manta`, `nudo`). No los copies.

## 8. API · P34

| Ruta | Quién |
|---|---|
| `GET /courses/{id}/assessments` | Docente. Evaluaciones con sección, cierre, entregas, por calificar y peso |
| `POST /courses/{id}/assessments` · `POST /courses/{id}/tasks` | Docente. `{section_id?}`: crea la actividad y la evaluación juntas |
| `GET /me/grading-queue` | Docente. Tareas y respuestas abiertas de todos sus cursos |
| `GET /courses/{id}/question-bank` | Docente. Propias y traídas, con su origen |
| `POST /courses/{id}/question-bank/import` · `DELETE /courses/{id}/question-bank/{question}` | Docente. `{question_ids[]}` del general · quitar la referencia |
| `POST /questions/{id}/make-general` | Docente con permiso de banco. `{skill_id}` de un banco general |
| `GET·POST /courses/{id}/teams` · `DELETE /courses/{id}/teams/{team}` · `PUT /courses/{id}/teams/members` | Docente |
| `GET /me/courses/{id}/certificate` | Alumno. Requisitos, avance y el certificado si ya lo tiene |
| `GET /me/certificates` | Alumno. Obtenidos y en camino |

Errores: `409 QUESTION_IN_USE` con los cuestionarios · `409 ASSESSMENT_HAS_ATTEMPTS` · `422 QUESTION_OF_ANOTHER_COURSE`.

## 9. En la base de datos
`database/sql/19_curso_centro.sql`: 3 tablas nuevas (`course_bank_questions`, `course_teams`, `course_team_members`); `question_banks`, `badges` y `skill_products` ganan `course_id`; el tipo `CERTIFICATE`; y se quita `courses.layout`. No modifica datos. **Si ya aplicaste la v14, ejecuta solo este archivo.**

## 10. Pruebas de aceptación
- [ ] Un docente nuevo crea un curso, un cuestionario, una tarea, el certificado e inscribe alumnos **sin salir del curso** y sin ayuda, en menos de 15 minutos.
- [ ] Todo lo creado desde un curso queda en ese curso, y al terminar se vuelve a la misma pestaña.
- [ ] Una pregunta propia no aparece en el banco general, en otro curso, ni por la API.
- [ ] Corregir una pregunta general la corrige en los cursos que la trajeron; los intentos ya rendidos conservan la versión que vio el alumno.
- [ ] El alumno encuentra su certificado en menos de 10 segundos desde el inicio.
- [ ] Ninguna pantalla de alumno o docente está a más de **3 toques** del menú.
- [ ] Ningún menú de alumno, docente o familia pasa de 10 opciones.
- [ ] En un jardín, la maestra pasa lista, envía la agenda y asigna un juego sin salir de su aula.
- [ ] Ninguna pantalla, correo ni aviso usa las palabras quipu, nudo, cuerda, enredo o manta.
