# NexoSkill · Tareas y Calificación v21

La subida de archivos es una actividad llamada **Tarea**, como en Moodle. El docente elige en ella cómo pone la nota: **base 10, base 20, letras** u otra base.

Prototipo: *Ver como docente → Evaluaciones → Tareas*, o desde un curso. Código: `prototipo/fuente/tarea.js`.

## 1. Escala de calificación
Una sola escala sirve para Tareas y para evaluaciones.

| Escala | El docente escribe | El alumno ve |
|---|---|---|
| Base 20 | 17.5 | 17.5 de 20 |
| Base 10 | 8.75 | 8.75 de 10 |
| Otra base (1 a 1000) | 87.5 | 87.5 de 100 |
| Letras | Toca **A** | A |

- **Letras:** trae dos modelos, `AD A B C` y `A B C D F`. Se cambian nombres, cantidad (2 a 8) y desde qué porcentaje empieza cada una. La más baja siempre empieza en 0%.
- **Los porcentajes de las letras son un valor de partida, no una norma.** Cada institución debe poner los suyos.
- **En colegios y jardines del Perú esto no basta.** La escala oficial `AD · A · B · C` califica **competencias**, no cursos, y no sale de convertir un porcentaje: la pone el docente por competencia, con su conclusión descriptiva. La construye P45 (`docs/28` §4.8). Esta escala sigue valiendo para tareas y para todo lo que no sea Educación Básica.
- **Nota para aprobar:** se elige en la misma escala. Al cambiar de base vuelve a su valor inicial: 10.5 en base 20, 5.5 en base 10.

### Cómo se guarda
- **La tabla es `grade_scales`** (`01_base.sql`): puntos o letras, decimales, nota para aprobar y archivo. No crees otra.
- La nota se guarda en **porcentaje** (`task_submissions.grade_percent`) o en fracción (evaluaciones). La escala solo la muestra.
- Con letras se guarda también la letra elegida (`grade_label`) y, como porcentaje, el **centro de su tramo**: en `AD A B C`, la A vale 80%.
- `referencia/GradingScale.php` hace la conversión y trae sus pruebas. El calificador de exámenes sigue calculando sobre 20 por dentro (`grade_20`) y se convierte al mostrar.
- **Una escala ya usada no se edita.** Si el docente la cambia, se archiva la anterior y se crea otra, para no alterar notas publicadas. Si ya hay notas, se pide confirmar y se muestra cómo quedaría cada una.

### En Moodle
Se envía el porcentaje por LTI (`scoreGiven` sobre `scoreMaximum` 100). Moodle lo muestra según el libro de calificaciones de cada curso: **para ver letras allí, hay que elegir letras también en Moodle**. Los tramos pueden no coincidir; ponlos iguales.

## 2. Configurar una Tarea

| Aquí | En Moodle | Campo en `tasks` |
|---|---|---|
| Archivos / Texto en la página | Submission types | `allow_file`, `allow_text` |
| Tipos permitidos | Accepted file types | `allowed_types`: PDF, imágenes, Word, Excel, ZIP |
| Cuántos archivos | Maximum number of uploaded files | `max_files` (1 a 20) |
| Tamaño de cada uno | Maximum submission size | `max_file_mb` (1 a 50) |
| Abre / Fecha límite | Allow submissions from / Due date | `opens_at`, `due_at` |
| Después del plazo: no se acepta | Cut-off date | `accept_late = false` |
| …marcada como tardía | — | `accept_late = true` |
| …baja por cada día | — (no lo trae) | `late_penalty_pct_per_day` |
| Base 10, base 20, letras | Maximum grade / Scale | `grade_scale_id` |
| Qué vas a revisar | Marking guide | `criteria_json` |

**Descuento por atraso:** cada día empezado baja ese porcentaje **de la nota obtenida**. 80% con un día a 10% queda en 72%. Se guardan las dos: `grade_percent` sin descuento y `final_percent` con él.

## 3. Entregar
- Arrastrar o elegir varios archivos. Se rechaza, con el motivo, lo que no es del tipo permitido, pesa de más o está vacío. Lo demás se conserva.
- Puede **cambiar su entrega** mientras no esté calificada y el plazo lo permita.
- El servidor comprueba el **contenido** del archivo, no su nombre. Antivirus antes de que el docente lo abra. Los ZIP no se descomprimen en el servidor.
- Los archivos son privados: enlace firmado que vence en 10 minutos. Nunca se muestran Word, Excel o ZIP dentro de la página; las imágenes se vuelven a generar sin datos de ubicación.

## 4. Calificar
- Lista de entregas a la izquierda, archivo al centro, nota a la derecha. Al guardar, pasa a la siguiente sin revisar.
- **Devolver para corregir** exige un comentario. El alumno puede volver a entregar aunque el plazo haya pasado, y conserva su marca de tardía.
- Los criterios marcados son una guía: **no suman solos**. La nota la pone el docente.

## 5. Tarea que nace de un examen
Al activar **«Pedir el desarrollo en una Tarea»**, las fotos que el alumno sube durante el examen llegan a una Tarea del mismo curso (`tasks.assessment_id`).

- Tiene **su propia escala**, igual o distinta a la del examen. Al crearse copia la del examen.
- El docente ve la foto junto a los puntos automáticos de esa pregunta.
- **Son dos notas separadas** (confirmado). Cuánto pesa cada una se configura en la pestaña Calificaciones del curso (`docs/18` §5). La de la Tarea empieza en 0.
- No se puede devolver para corregir: el examen terminó.
- Si la evaluación no pertenece a un curso, no se crea la Tarea: las fotos se revisan desde los resultados del examen.

## 6. Puntaje por partes en un examen
`assessments.partial_credit`:
- **Activado** (por defecto): un inciso a medias suma lo que está bien. Ver `docs/16` §2.
- **Apagado:** cada inciso vale todo o nada. Los demás incisos no se afectan.

## 7. Qué se construye
Lo hace P49, en el módulo `Academic`. Las tablas ya están: `tasks` y `task_submissions` en `01_base.sql`, y lo de §2 en `06_evaluacion.sql`.

1. `TaskSubmissionService::submit` recibe varios archivos y calcula los días de atraso con `due_at`.
2. `TaskSubmissionService::grade` recibe el texto que escribió el docente y lo convierte con `GradingScale`.
3. Lo que configura el docente entra en la versión publicada del curso (`course_versions.snapshot`): el alumno lee de ahí, no del borrador.
4. La exportación del libro de notas admite puntos y letras.
5. Pueden convivir dos escalas de base 20 con distinta nota para aprobar. Las archivadas no se ofrecen.
6. Escala por defecto: la marcada `is_default`. Al crear una institución se carga una.
7. Al devolver una entrega, el servidor vacía la nota anterior: con nota puesta, la base no acepta la nueva entrega.

## 8. Pruebas de aceptación
1. La misma nota de 80% se ve como 16 de 20, 8 de 10 y A.
2. 21 sobre 20, −1 y una letra que no existe se rechazan sin borrar el comentario.
3. Un `.exe` renombrado a `.pdf` se rechaza.
4. Un alumno no abre el archivo de otro ni con el enlace copiado después de 10 minutos.
5. Cambiar la escala de una Tarea con notas muestra el efecto antes de aplicarlo.
6. Una entrega devuelta se rehace fuera de plazo y conserva su marca.
