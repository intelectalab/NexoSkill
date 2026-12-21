# NexoSkill · Exámenes y Avisos v21

Mismas posibilidades que el cuestionario de Moodle, con lenguaje simple. El prototipo tiene el editor completo: *Ver como docente → Evaluaciones*. El interruptor **«Ver nombres de Moodle»** muestra el término original junto a cada opción; consérvalo, ayuda a quien ya conoce Moodle.

## 1. Cómo se configura
Cinco pasos con un resumen en una frase siempre visible («Abre el lunes 9:00. Cada alumno tiene 2 h. Un solo intento…»):

1. **Tipo.** Dónde se rinde (§1.1) y cuatro plantillas que llenan todo: práctica libre, práctica calificada, examen parcial o final, simulacro de admisión.
2. **Preguntas.** Por tema, nivel, cantidad y puntos. Cada alumno recibe otras preguntas del mismo nivel y otros valores.
3. **Tiempo.** Fechas, duración, intentos y excepciones por alumno.
4. **Seguridad.**
5. **Resultados.** Qué ve el alumno y cuándo.

Antes de publicar, el sistema **bloquea**: sin preguntas, cierre anterior a la apertura, duración mayor que la ventana. Y **advierte**: respuesta correcta visible con intentos pendientes, menos de 1.2 minutos por pregunta, examen final sin clave, intentos ilimitados con promedio.

### 1.1 En casa o en la universidad
Los clientes usan las dos modalidades. El docente la elige en el primer paso y se ajusta lo demás. Puede cambiar cualquier detalle después.

| | En la universidad | En casa |
|---|---|---|
| `venue` | `CAMPUS` | `HOME` |
| Pantalla completa | Sí | No: en casa hay avisos del sistema, celulares y cortes |
| Salir de la ventana | Se entrega solo tras 3 salidas | Solo se registra |
| Clave de ingreso | Dictada en el aula | Llega con la convocatoria |
| Red permitida | La del laboratorio | Cualquiera |
| Safe Exam Browser | Recomendado | Solo si cada alumno lo instaló antes |
| Desarrollo en papel, como Tarea | Opcional | **Sí** |
| Preguntas y valores distintos | Sí | **Sí, es la medida principal** |
| Tiempo extra para entrar | No | Al menos 30 minutos de ventana |

El sistema **bloquea** un examen en casa que solo acepta la red de la universidad y **advierte** uno en la universidad sin clave ni red.

**Seamos claros con el cliente:** en casa nada impide usar otro celular o pedir ayuda. Lo que funciona es que cada uno tenga otros valores, que suba su desarrollo y que una parte de la nota se rinda presencial.

## 2. Equivalencia con Moodle

| Aquí | Moodle | Campo |
|---|---|---|
| Abre / Cierra | Open / Close the quiz | `assessment_assignments.opens_at`, `closes_at` |
| Duración | Time limit | `duration_minutes` |
| Cuando se acaba el tiempo: se entrega solo | Open attempts are submitted automatically | `on_time_expired = SUBMIT` |
| …le damos unos minutos para entregar | Grace period | `GRACE` + `grace_minutes` |
| …si no entregó, no cuenta | Attempts must be submitted before time expires | `DISCARD` |
| Intentos | Attempts allowed | `max_attempts` (nulo = ilimitados) |
| Qué nota vale | Grading method | `grading_policy`: mejor, promedio, primero, último |
| Espera entre intentos | Enforced delay | `delay_after_first_min`, `delay_after_later_min` |
| Continuar desde el intento anterior | Each attempt builds on the last | `build_on_last` |
| Preguntas por pantalla | New page | `questions_per_page` |
| Puede ir y volver / solo avanza | Navigation method | `navigation` |
| Mezclar orden y opciones | Shuffle | `shuffle_questions`, `shuffle_options` |
| Al terminar | Deferred feedback | `behaviour = DEFERRED` |
| Al instante | Immediate feedback | `IMMEDIATE` |
| Con reintentos | Interactive with multiple tries | `INTERACTIVE` |
| Según su seguridad | Certainty-based marking | `CERTAINTY` |
| Descuento por error | Nota negativa por opción | `wrong_penalty_pct` |
| Qué ve y cuándo | Review options | `review_json` |
| Mensaje según la nota | Overall feedback | `feedback_bands_json` |
| Base 10, base 20, letras y nota para aprobar | Maximum grade / Scale / Grade to pass | `grade_scale_id` (`docs/17`) |
| Puntos por partes | Partial credit | `partial_credit` |
| Clave de ingreso | Require password | `assessment_access_rules.access_code_hash` |
| Solo desde estas redes | Require network address | `allowed_networks` |
| Pantalla completa | Full screen pop-up | `require_fullscreen` |
| Safe Exam Browser | SEB | `require_seb`, `seb_config_keys` |
| Excepciones por alumno | User overrides | `assessment_overrides` |

**Moodle tiene y aquí no:** comportamiento adaptativo (lo cubre «con reintentos»), condiciones de disponibilidad entre actividades (las maneja el curso) y excepciones por grupo (se resuelven asignando la sección con otras fechas). **Aquí hay y Moodle no trae de fábrica:** límite de salidas de ventana, vigilancia en vivo, reserva de capacidad y aviso a todos durante el examen.

## 3. Rendir un examen
- Al empezar, el servidor fija versiones, semillas, orden y `expires_at`: lo menor entre la duración (con su excepción) y el cierre.
- **Guardado automático:** cada cambio va a `PUT …/draft` 2 segundos después del último toque, y al cambiar de pregunta. Un borrador no se califica hasta la entrega.
- **Sin conexión:** la respuesta queda en el dispositivo con una franja visible, y se envía al volver si el plazo no venció. El reloj no se detiene. El docente puede agregar tiempo.
- **Reanudar** en otro equipo: cierra la sesión anterior y continúa donde quedó.
- **Mapa de preguntas:** respondida, sin responder, marcada para revisar. Con navegación secuencial, las demás se desactivan y el servidor también lo exige (`409 NAVIGATION_LOCKED`).
- **Entregar:** una ventana dice cuántas faltan y cuáles, con enlace a cada una.
- **Tiempo vencido:** un job cierra cada 15 segundos, aunque el alumno haya apagado el equipo. Tolerancia de red: 5 segundos.
- **Periodo de gracia:** solo puede entregar; las respuestas quedan bloqueadas en pantalla y en el servidor.

## 4. Puntaje
Implementación probada en `referencia/exam_scoring.py`.

- **Diferido e inmediato:** fracción del tipo. Error completo con descuento: `−wrong_penalty_pct`. En blanco: 0. Un puntaje parcial no se descuenta.
- **Con reintentos:** hasta 3; cada fallo resta un tercio.
- **Según su seguridad:**

| Seguridad | Acierta | Falla |
|---|:-:|:-:|
| Poca | 1/3 | 0 |
| Bastante | 2/3 | −2/3 |
| Mucha | 1 | −2 |

  Explícalo al alumno antes de empezar y permite practicarlo sin nota.
- **Nota:** `puntos ÷ puntos máximos × 20`, nunca menor que 0. Para Moodle se envía `scoreGiven` sobre `scoreMaximum = 20`.
- **Respuestas abiertas:** la evaluación queda `IN_REVIEW`. El alumno ve su nota parcial con el aviso «falta que tu docente revise N». Al publicar la última revisión se recalcula y se reenvía a Moodle.

## 5. Seguridad, sin prometer de más
Ninguna medida es infalible desde un navegador: una segunda pantalla o un celular no se detectan. Lo que más ayuda es que **cada alumno tenga otros números**.

| Medida | Qué hace | Límite real |
|---|---|---|
| Variantes por alumno | Copiar el resultado no sirve | El procedimiento sí se puede compartir |
| Clave de ingreso | Impide abrir antes de tiempo | Se puede reenviar. Cámbiala entre turnos |
| Red permitida | Solo desde los laboratorios | Con VPN o IP variable no sirve |
| Salidas de ventana | Registra y, al pasar el límite, entrega | Una llamada también cuenta. **Es un indicio, no una prueba** |
| Pantalla completa | Reduce distracciones | En iPhone no está disponible: no la exijas allí |
| Safe Exam Browser | Bloquea otros programas | Hay que instalarlo. Es lo más firme en laboratorio |

- Ninguna sanción es automática más allá de la entrega. El docente decide con la bitácora (`exam_events`) a la vista.
- No se graba cámara, micrófono ni pantalla. Si un cliente lo pide, es otro servicio, con otro análisis de datos personales.

## 6. Vigilar en vivo
Tablero por alumno: avance, conexión, salidas y entrega. Acciones: dar tiempo a uno o a todos, enviar un aviso a todos, cerrar un intento (pide motivo). Se actualiza por WebSocket, como máximo 1 vez por segundo; si cae, consulta cada 10 segundos.

## 7. Capacidad
- Al publicar, se suman los `expected_takers` de los exámenes que coinciden en horario. Si superan `max_concurrent_exam_takers`, el docente ve qué examen choca y qué horarios hay libres.
- **Nunca se expulsa a quien ya empezó.** Si el límite se llena, quien llega espera en una cola de ingreso con su posición; su tiempo corre desde que entra. Si el examen tiene hora fija de cierre, se avisa al docente para que la extienda.
- El máximo previsto hoy es de **200 a la vez**. Para un examen de ese tamaño: ingreso escalonado en 60 segundos al azar y sin despliegues durante la ventana. Cálculo de carga en `docs/12` §5.

## 8. Ventanas, notificaciones y alertas

| Elemento | Cuándo | Ejemplo |
|---|---|---|
| **Ventana** | Hay que decidir o confirmar | Entregar, salir, «te faltan 2 preguntas», tiempo vencido |
| **Tarjeta en la esquina** | Algo cambió y no bloquea | «Quedan 5 minutos», «Volvió la conexión», «Nueva nota» |
| **Campana** | Historial | Evaluaciones, clases, notas, mensajes |
| **Correo y WhatsApp** | La persona no está en la plataforma | Examen mañana, nota publicada |

| Momento | Aviso | Canales |
|---|---|---|
| Se publica una evaluación | Título, fechas, duración | Campana, correo |
| 24 h y 1 h antes | Recordatorio | Campana, correo; WhatsApp si está activo |
| Quedan 5 y 1 minutos | Tarjeta | Solo en el examen |
| Se publica la nota | Nota o «ya puedes verla» | Campana, correo |
| Clase en 10 minutos | Enlace interno a la clase | Campana, WhatsApp |
| Docente: entregas por revisar | Resumen diario | Campana, correo |

- No más de 3 avisos por día y persona fuera del examen; el resto se agrupa.
- Nada entre 20:00 y 08:00, salvo lo que la persona pidió para esa hora.
- Durante un examen se silencia todo lo que no sea del examen.
- Las ventanas se cierran con Escape, devuelven el foco y nunca tapan el reloj sin opción de seguir.
- `action_path` es una ruta interna. La base rechaza enlaces externos.
