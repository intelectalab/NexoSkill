# NexoSkill · Compartir en el Curso, Preguntas Básicas y Mi Ruta v21

Tres pedidos: que en **todas las aulas** se puedan compartir textos, archivos y videos, con actividades y recursos como los de Moodle; que las **preguntas básicas** estén a la vista y se respondan tocando; y que **academias y centros de capacitación** tomen como base el modelo *Nexo 16*.

Este documento manda sobre esos temas. Si `docs/15`, `docs/18`, `docs/22`, `docs/23` o `docs/25` dicen otra cosa, vale este.

Prototipo: `prototipo/fuente/recur.js` (compartir, recursos y actividades), `comp.js` (preguntas) y `rutap.js` (mi ruta, retos, cuaderno de errores y práctica). Todos en `prototipo/fuente/`.

## 1. La caja «Comparte con tus alumnos»
Está arriba del contenido de **cada curso, en las seis plantillas**, para quien puede editarlo. No hace falta activar el *Modo edición*.

1. El docente escribe, pega un enlace, adjunta archivos o graba su voz.
2. Ve qué se va a publicar antes de tocar el botón: «Video: Repaso · Archivo: Guía 1».
3. Elige la sección y toca **Publicar**.

| Lo que pone | En qué se convierte |
|---|---|
| Texto | `LABEL`: se lee directo en el curso, sin abrir nada |
| Enlace de YouTube, Vimeo, Bunny o `.mp4`, o código para insertar | `VIDEO`, listo para agregarle preguntas (`docs/20`) |
| Otro enlace `https://` | `LINK` |
| Archivo de video · de audio | `VIDEO` · `AUDIO` |
| `.zip` con manifiesto SCORM válido | `SCORM` |
| Cualquier otro archivo | `DOCUMENT` |

- Si hay **un solo** enlace o archivo y un texto corto de una línea, el texto es su título. Si no, el texto se publica aparte, encima.
- Hasta 15 archivos por publicación, de 200 MB como máximo cada uno (50 MB en las publicaciones de alumnos).
- Todo se crea en **una transacción**. Si un archivo falla, no se publica nada y se dice cuál.
- Si el curso está publicado, avisa a los inscritos una sola vez, no una por archivo. Si es borrador, lo dice.
- Al alumno le aparece *Nuevo* durante 3 días o hasta que lo abre.

## 2. «Añadir actividad o recurso»
El selector tiene buscador y tres grupos. En negrita, lo nuevo.

| Grupo | Elementos |
|---|---|
| **Recursos**, para compartir material | **Texto** · Archivo · Video · **Audio** · Enlace · Página · **Carpeta** · **Libro** · Paquete SCORM |
| **Actividades para participar** | Foro (**ahora con archivos**) · **Muro para compartir** · **Elección** · Encuesta · **Glosario** · Clase en vivo |
| **Actividades para practicar y evaluar** | Actividad interactiva · Práctica por niveles · Juego con dibujos (jardín y colegio) · Cuestionario · Tarea · Certificado |

| Nuevo | `type` | Reglas | Se completa |
|---|---|---|---|
| Texto | `LABEL` | Nunca es obligatorio ni cuenta en el avance. Título opcional | — |
| Audio | `AUDIO` | Archivo o grabación de hasta 5 minutos. Pide escribir lo que dice, para quien no puede oírlo | Al marcarlo |
| Carpeta | `FOLDER` | Hasta 30 archivos de 50 MB | Al marcarla |
| Libro | `BOOK` | De 2 a 40 páginas con título. Índice al lado. Recuerda hasta dónde leyó | Al llegar a la última página |
| Elección | `CHOICE` | 2 a 12 opciones, con cupo opcional: sirve para formar grupos. Se puede cambiar el voto | Al votar |
| Glosario | `GLOSSARY` | Alfabético y con buscador. El docente decide si los alumnos agregan palabras y si las revisa antes | Al agregar una palabra, o al marcarlo si no pueden |
| Muro | `WALL` | Cada uno publica texto, fotos, archivos o video. El docente puede revisar antes | Al publicar |

**Siguen sin incluirse:** wiki, taller entre pares, base de datos y mensajería privada.

## 3. Lo que comparten los alumnos
- Comparten en el **Muro** y en el **Foro**: hasta 10 archivos de 50 MB por publicación. La imagen se ve, el video y el audio se reproducen ahí mismo, lo demás se descarga.
- **En cursos con menores, el muro y el glosario nacen con revisión.** En el jardín es obligatoria y no se puede apagar. El niño ve «Tu docente la revisará».
- Lo pendiente lo ven solo su autor y el personal. La base lo cumple: un alumno no puede publicarse a sí mismo aunque lo pida por la API.
- El foro acepta archivos salvo que el docente lo apague en esa actividad.
- **Archivos:** se revisan con antivirus antes de que otro los abra; se sirven desde un dominio sin sesión, con enlace firmado de 10 minutos y `Content-Disposition: attachment`, salvo imagen, audio y video. Se quitan los datos de ubicación de las fotos. `.html`, `.svg` y ejecutables se rechazan.
- Los enlaces se muestran como texto con `rel="noopener noreferrer nofollow"`. No se incrusta nada que no sea de los tres proveedores de video.
- En la elección, el alumno ve cuántos votos hay, **nunca quién votó**. El docente sí lo ve.

## 4. Preguntas: los básicos primero
Los tipos básicos ya existían, escondidos en una lista desplegable. Ahora *Crear pregunta* empieza con una **galería con dibujo**, y la primera pestaña trae los diez de siempre:

| En pantalla | En Moodle | `kind` |
|---|---|---|
| Verdadero o falso | Verdadero/Falso | `tf` |
| Opción múltiple | Opción múltiple, una respuesta | `single` |
| Varias respuestas | Opción múltiple, varias respuestas | `multi` |
| Respuesta corta | Respuesta corta | `short_text` |
| **Numérica** (formulario nuevo) | Numérica | `numeric` |
| Emparejar | Emparejamiento | `match` |
| Completar espacios | Arrastrar palabras al texto | `drag_words` |
| Ordenar | Ordenamiento | `order` |
| Respuesta abierta | Ensayo | `essay` |
| Calculada | Calculada | `parametric_num` |

Las otras pestañas: *Juegos* (8), *Lectura y voz* (4) y *Ciencias e ingeniería* (5). Son los mismos contratos de `docs/10`: no se agregó ninguno. «Ver nombres de Moodle» muestra el equivalente en cada ficha.

**La misma galería en tres lugares**, con el botón **+ Agregar pregunta**:
- **Cuestionario:** se escribe la pregunta y se vuelve al cuestionario con ella puesta. También se toma del banco, de un tema al azar o con IA. Un cuestionario nuevo empieza **vacío**.
- **Simulacro:** igual, dentro de cada área.
- **Banco** del curso y general.

Mejoras del formulario:
- **Editar.** Antes solo se podía borrar y volver a escribir. Crea una versión nueva (`question_versions`); los intentos ya rendidos conservan la suya.
- **Explicar cada error**, en opción múltiple: un mensaje por cada opción equivocada. Va en `question_version_secrets`, no en lo que recibe el navegador.
- **Imagen** en la pregunta, con su descripción: `prompt_json.image = {file_id, alt}`. La pantalla pide la descripción para quien no puede ver la imagen.

## 5. Responder, más interactivo
Vale en todas las aulas, en práctica y en examen.

- Opción múltiple: fichas con letra. Se elige con un toque o con las teclas A, B, C…
- Verdadero o falso: dos fichas grandes con ✓ y ✗. Teclas V y F.
- Ordenar, emparejar y completar: **se arrastra** con el mouse o el dedo. Tocar y las flechas siguen funcionando: quien no puede arrastrar responde igual.
- Al comprobar, la ficha se mueve apenas. Con *reducir movimiento* activado en el equipo, no.

## 6. Academias y centros de capacitación
Se tomó la idea del modelo, no la copia: sin sus textos, sin gemas y con los colores de cada institución.

### 6.1 Mi ruta, la pantalla de inicio
1. **Te toca ahora:** un tema y un botón, *Practicar*. Primero va lo que marcó por profundizar.
2. **Cuatro cifras:** temas, por profundizar, dominados y puntos.
3. **Mis temas:** una fila por tema, con sus cinco niveles, su estado y lo que sigue. *Me falta profundizar* abre una nota: «¿Qué te falta entender?».
4. **Agrega un tema:** sugerencias de un toque. También desde cada curso en *Explorar cursos*: «+ Porcentajes a mi ruta».
5. Sus cursos en marcha, las rutas que armó la institución y los bloques que la institución eligió.

| Estado | `depth_status` | Cuándo |
|---|---|---|
| En cola | `QUEUED` | No practicó |
| En curso | `EXPLORING`, `PROFICIENT` | Practicó algún nivel |
| **Por profundizar** | `NEED_DEPTH` | Lo marcó él (`STUDENT`) o el sistema tras tres errores en el mismo nivel (`SYSTEM`) |
| Dominado | `MASTERED` | Los cinco niveles |

Usa `student_learning_paths` y `student_path_items`, que ya existían. **No confundir con las rutas de la institución** (`learning_paths`, `docs/25` §2): en pantalla, la propia es *Mi ruta* y las otras son *Rutas*.

**El docente lo ve.** Su panel muestra *Lo que piden profundizar*: el tema, cuántas personas y un botón para compartir material en ese curso. La nota la ven el alumno y el personal; la pantalla del alumno se lo dice.

En un centro, los niveles 2 a 5 de un tema se abren con el curso que lo enseña. El nivel 1 es libre.

**Dos vistas de la misma ruta.** Además de la lista descrita arriba, *Mi ruta* tiene una **vista de camino**, con un nodo por tema y su estado: es lo que las academias reconocen cuando piden «una vista como Duolingo». Las dos vistas muestran los mismos temas y los mismos estados, de la misma consulta; el alumno elige y su elección se recuerda. No cambia el modelo de datos. Lo construye P42 (`docs/28` §4.4).

### 6.2 Práctica en dos paneles
A la izquierda, la idea del tema, un botón para ver un ejemplo y *Me falta profundizar*. A la derecha, la pregunta. En celular, la idea queda en una franja corta arriba.

**Segunda oportunidad.** Al fallar la primera vez, no se marca error: aparece una pista según lo que respondió y vuelve a intentar. En opción múltiple, la opción equivocada queda descartada.

| Resultado | Cuenta como |
|---|---|
| Acierta a la primera, sin ver el ejemplo | Sin ayuda: suma para dominar |
| Acierta en el segundo intento | Con ayuda: hay que repetirlo después |
| Falla dos veces | Error: va al *Cuaderno de errores* |

No hay segunda oportunidad en verdadero o falso, con dos opciones, en respuestas abiertas, en retos, en la prueba de nivel ni en exámenes. Tampoco en los otros tipos de institución: la regla es de la plantilla (`practice_second_chance`).

La pista **no revela la correcta**. Sale de la explicación de esa opción, del error típico o, si no hay, de un texto general.

### 6.3 Cuaderno de errores
Antes guardaba solo el tema. Ahora muestra **la pregunta que falló**, su respuesta y por qué, y *Practicar una parecida*. Sale de la lista al acertar dos veces seguidas sin ayuda. En las demás instituciones se llama *Repasar errores* y funciona igual.

### 6.4 Retos
Metas cortas con premio. Los crean el docente o la administración: hasta 4 temas, un nivel, de 3 a 20 preguntas, una meta en porcentaje, tiempo opcional, puntos y una insignia.

- El premio se entrega **una sola vez por persona**. Repetir es libre y no suma.
- Las preguntas cambian en cada intento. No afecta el nivel dominado ni las notas.
- Con tiempo, manda el reloj del servidor, con 15 segundos de tolerancia.
- **Puntos** = 10 por cada nivel dominado + el premio de cada reto. Muestran avance. No se compran, no se canjean y no hay tabla de posiciones. En la base son `XP`; en estas plantillas no se muestran gemas.
- Eliminar un reto conserva puntos e insignias ya ganados: se archiva.

### 6.5 Menús

| Rol | Menú |
|---|---|
| **Alumno de academia** | Mi ruta · Mis cursos · Explorar cursos · Retos · Simulacros · Cuaderno de errores · Calendario · Mis avances · Mis certificados · Mi plan |
| **Participante de un centro** | Igual, con *Mis compras* en lugar de *Mi plan* |
| **Docente** de academia o centro | El suyo, más *Retos* |

## 7. API · P38
Todas bajo `/api/v1`, con las reglas de `docs/04` §1.

| Método y ruta | Quién | Nota |
|---|---|---|
| `POST /courses/{id}/share` | Docente | `{section_id, text, links[], file_ids[], idempotency_key}` → elementos creados. `POST …/share/preview` devuelve lo mismo sin guardar |
| `POST /courses/{id}/resources` · `/activities` | Docente | Aceptan los tipos nuevos |
| `PUT /resources/{id}/files` · `/pages` | Docente | Reemplaza la lista completa y su orden |
| `PUT /resources/{id}/reading` | Alumno | `{page}`. Nunca baja; en la última, completa |
| `PUT /activities/{id}/sharing` | Docente | Permisos, revisión y resultados |
| `PUT /activities/{id}/vote` | Alumno | `{option_id}` → `409 OPTION_FULL` |
| `GET /activities/{id}/votes` | Todos | Alumno: totales, o vacío. Docente: también nombres |
| `GET, POST /activities/{id}/entries` · `/wall` | Curso | `status` lo pone el servidor |
| `PATCH /entries/{id}` · `/wall-posts/{id}` | Docente | `{status:"PUBLISHED"}` |
| `POST /uploads` | Curso | `purpose: course_post`. Hasta 50 MB; devuelve `file_id` al pasar el antivirus |
| `GET /me/path` · `POST, PATCH, DELETE /me/path/items` | Alumno | Orden, estado y nota |
| `GET /courses/depth-requests` | Docente | Temas y cantidad |
| `GET /challenges` · `POST, PATCH /challenges` | Todos · Docente | |
| `POST /challenges/{id}/attempts` | Alumno | Sortea las preguntas. La respuesta va por las sesiones de `docs/04` §5 |
| `GET /me/errors` | Alumno | Con la última pregunta fallada y su explicación |

La segunda oportunidad va en la respuesta de `PUT /sessions/{id}/items/{itemId}/answer`: `{"retry":true,"hint":"…","discard":["b"]}`. **Nunca incluye la correcta.**

## 8. En la base de datos
`database/sql/24_compartir_retos_preguntas.sql`. **13 tablas nuevas:** `resource_files`, `book_pages`, `book_reading`, `activity_sharing`, `choice_options`, `choice_votes`, `glossary_entries`, `wall_posts`, `wall_likes`, `post_files`, `challenges`, `challenge_skills`, `challenge_attempts`.

- `app.choice_vote(opción)`: única forma de votar. Bloquea la opción, así el cupo no se pasa. Con 20 votos simultáneos y cupo 7, entraron 7.
- `app.choice_results(actividad)`: los totales que cada uno puede ver.
- `app.challenge_finish(intento, porcentaje)`: cierra y premia en un solo acto. Solo la llama el servidor, con el porcentaje que calculó.
- `app.depth_requests()`: lo que el grupo marcó, solo para el personal.
- El disparador `sharing` pone `PENDING` o `PUBLISHED` según la actividad, ignora lo que mande el alumno y rechaza archivos que no subió él.

Los tipos nuevos entran también en `course_versions.snapshot` (`docs/18` §2).

## 9. Pruebas de aceptación
1. En las seis plantillas, un docente publica en un paso un texto, un video y un PDF, y el alumno los ve con *Nuevo*.
2. Un solo enlace con un texto corto usa ese texto como título.
3. Un `.html` renombrado a `.pdf` se rechaza.
4. Cada uno de los 13 tipos nuevos y anteriores valida su formulario y dice qué falta.
5. Una alumna publica en un muro con revisión: otro alumno no ve ni el texto ni el archivo hasta que el docente acepta.
6. Dos alumnos votan a la vez por el último lugar: entra uno.
7. Los 26 tipos del editor se crean, se prueban, se guardan y se editan desde la galería.
8. Agregar, editar y quitar una pregunta sin salir del cuestionario. Un intento anterior conserva la versión que rindió.
9. Ordenar, emparejar y completar, con mouse, con el dedo y solo con teclado.
10. Al primer fallo, la respuesta de la API no contiene la correcta.
11. Acertar en el segundo intento no domina el nivel.
12. Un reto logrado tres veces deja un solo movimiento en `reward_ledger`.
13. La nota «me falta profundizar» llega al docente y no la ve otro alumno.
14. Nada se desborda a 360 px.
