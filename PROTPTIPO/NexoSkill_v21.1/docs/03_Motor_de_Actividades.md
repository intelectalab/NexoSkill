# NexoSkill · Motor de Actividades v21

Reglas comunes y contrato de los 15 tipos originales. **El catálogo completo, con los 36 contratos nuevos, está en `docs/10`.** El validador, el calificador, el constructor docente, el importador y el componente React comparten **un solo esquema JSON por tipo** (`resources/schemas/activities/<kind>.json`).

## 1. Reglas comunes

- `prompt` → `question_versions.prompt_json`. Viaja al navegador.
- `secret` → `question_version_secrets.answer_key_json`. **Nunca viaja** antes de cerrar el ítem.
- `response` → lo que envía el alumno.
- Los elementos se identifican por `id` corto y neutro (`o1`, `o2`). **Nunca por su texto ni por un id que sugiera la respuesta** (`correcta`, `distractor1`).
- El servidor baraja alternativas, fichas y parejas con la semilla de la sesión.
- Todo `prompt` tiene `stem_html` y puede tener `scene` (imagen o gráfico) con `alt`.
- Puntaje: fracción de 0 a 1 × `max_points`. `is_correct` es verdadero solo con fracción 1.
- En `MOCK_EXAM` no hay puntaje parcial: rige la fórmula oficial.
- Los descuentos, la certeza y los reintentos se aplican **después** de la fracción del tipo: `docs/09` §4.

```json
// prompt común
{ "stem_html": "<p>¿…?</p>",
  "scene": { "type": "image", "asset_id": "uuid", "alt": "ECG de 12 derivaciones" },
  "...": "campos del tipo" }
```

**Retroalimentación** (`distractor_feedback_json`): mapa de `id` de opción o clave de error a texto. Si no hay una específica, se muestra la explicación general.

---

## 2. Tipos

### 2.1 `single` — selección única
```json
prompt   { "options": [ {"id":"o1","html":"…"}, {"id":"o2","html":"…"} ] }
secret   { "correct": "o2" }
response { "selected": "o2" }
```
De 2 a 6 opciones. Todo o nada.

### 2.2 `multi` — selección múltiple
```json
prompt   { "options": [ … ], "instruction": "Marca todas las correctas" }
secret   { "correct": ["o1","o3"] }
response { "selected": ["o1","o4"] }
```
Parcial: `max(0, (aciertos − errores) / total_correctas)`. Marcar todo no da puntos.

### 2.3 `tf` — verdadero o falso
```json
prompt   { "statements": [ {"id":"s1","html":"…"} ] }
secret   { "values": {"s1": false} }
response { "values": {"s1": true} }
```
De 1 a 6 afirmaciones. Parcial: aciertos ÷ total.

### 2.4 `drag_classify` — clasificar
```json
prompt   { "items":[{"id":"i1","html":"Enalapril"}], "buckets":[{"id":"b1","label":"Eje renina-angiotensina"}] }
secret   { "map": {"i1":"b1"} }
response { "map": {"i1":"b1"} }
```
De 2 a 5 grupos y hasta 12 fichas. Parcial: aciertos ÷ fichas. Se exige clasificar todas.

### 2.5 `drag_words` — completar con palabras
El docente escribe `El corazón tiene [cuatro] cavidades` y agrega distractores. El servidor separa texto y clave.
```json
prompt   { "segments":["El corazón tiene ",{"slot":"s1"}," cavidades"], "bank":[{"id":"w1","text":"tres"},{"id":"w2","text":"cuatro"}] }
secret   { "slots": {"s1":["w2"]} }
response { "slots": {"s1":"w2"} }
```
Dos fichas con el mismo texto son equivalentes. Parcial: aciertos ÷ espacios.

### 2.6 `mark_words` — marcar en el texto
```json
prompt   { "tokens":[{"id":"t1","text":"La"},{"id":"t2","text":"aorta"}], "instruction":"Marca los sustantivos" }
secret   { "correct": ["t2"] }
response { "marked": ["t2"] }
```
Parcial igual que `multi`.

### 2.7 `order` — ordenar
```json
prompt   { "items":[{"id":"i1","html":"…"},{"id":"i2","html":"…"}] }
secret   { "sequence":["i2","i1"], "alternatives":[] }
response { "sequence":["i2","i1"] }
```
De 3 a 8 elementos. Parcial: pares consecutivos correctos ÷ (n − 1). El orden inicial nunca es el correcto.

### 2.8 `match` — emparejar
```json
prompt   { "left":[{"id":"l1","html":"…"}], "right":[{"id":"r1","html":"…"}] }
secret   { "pairs": {"l1":"r1"} }
response { "pairs": {"l1":"r1"} }
```
`right` puede tener elementos sobrantes. Parcial: aciertos ÷ pares.

### 2.9 `hotspot` — ubicar en una imagen
```json
prompt   { "scene":{"type":"image","asset_id":"uuid","alt":"…"}, "max_points_to_mark":1 }
secret   { "zones":[ {"id":"z1","shape":"circle","cx":0.598,"cy":0.753,"r":0.08},
                     {"id":"z2","shape":"polygon","points":[[0.1,0.1],[0.2,0.1],[0.2,0.3]]} ], "required":["z1"] }
response { "points":[ {"x":0.60,"y":0.75} ] }
```
Coordenadas de 0 a 1. **`r` es una fracción del ancho** y la distancia se calcula en píxeles de la imagen original; con porcentajes separados, el círculo sería un óvalo. Debe haber alternativa sin ratón: una cuadrícula navegable con teclado.

### 2.10 `image_overlay` — imagen con capas
```json
prompt   { "scene":{…}, "layers":[ {"id":"c1","label":"Vasos","asset_id":"uuid"} ], "question":{"kind":"single","options":[…]} }
secret   { "question":{"correct":"o2"} }
reveal_layers_json [ {"id":"c9","label":"Lesión señalada","asset_id":"uuid"} ]
response { "question":{"selected":"o2"}, "layers_shown":["c1"] }
```
Hay dos clases de capas: las **de apoyo**, que van en el `prompt`, y las **reveladoras**, que van en la parte secreta y solo se entregan al cerrar el ítem o, en autoaprendizaje, al pedirlas como pista. `question` admite `single`, `multi` o `hotspot`.

### 2.11 `slider_lab` — manipulable
```json
prompt   { "simulation":"mru", "params":{"time_s":5}, "controls":[{"id":"v","label":"Velocidad","unit":"m/s","min":4,"max":40,"step":2,"initial":10}] }
secret   { "targets":{"v":{"value":24,"tolerance":0}} }
response { "values":{"v":24} }
```
Simulaciones incluidas: `mru`, `mruv`, `linear_function`, `quadratic_function`, `trig_function`, `lever`, `dose_weight`, `simple_interest`, `compound_interest`. Agregar otra requiere un componente React y su prueba. Parcial: controles correctos ÷ total. El objetivo debe coincidir con un paso del control.

**Importante:** el control no se vuelve a crear mientras se arrastra; solo se actualiza el gráfico. `initial` nunca es la respuesta.

### 2.12 `equation_builder` — armar una expresión
```json
prompt   { "tokens":[{"id":"t1","tex":"3x"},{"id":"t2","tex":"+"}], "domain":"algebra" }
secret   { "accepted":[["t1","t2","t3","t4","t5"]], "equivalence":"symbolic_equation" }
response { "tokens":["t1","t2","t3","t4","t5"] }
```
`equivalence`: `exact` (química) o `symbolic_equation`, que acepta `4 + 3x = 19` y `19 = 3x + 4` comprobando que ambas diferencias sean proporcionales. Todo o nada.

### 2.13 `parametric_num` — numérica con variables
```json
prompt   { "template":"Calcula el {a}% de {b}", "answer_unit":null }
secret   { "variables":{"a":{"choices":[10,20,25]},"b":{"range":[100,400],"step":50}},
           "constraints":["b > a"], "formula":"a*b/100",
           "tolerance":{"type":"absolute","value":0.01}, "units":[], "explanation_template":"({a}/100) × {b} = {ans}" }
response { "value":"50", "unit":null }
```
- El `prompt` solo contiene la plantilla. Los valores del alumno están en `submission_items.variables_json`.
- **Las variables posibles y la fórmula son secretas.** Verlas permitiría deducir el patrón.
- `tolerance.type`: `absolute`, `relative` (porcentaje) o `significant_figures`.
- Acepta coma o punto decimal, fracción (`3/4`) y notación científica.
- Al publicar se prueban 200 semillas: sin divisiones entre cero, resultados finitos y restricciones cumplibles.
- "Otra variante" existe solo en `SELF_SIMULATION` y crea un ítem nuevo.

### 2.14 `symbolic` — expresión equivalente
```json
prompt   { "template":"Halla f'(x) si f(x) = {a}x^3 + {b}x^2 - 5x + 9", "allowed_variables":["x"] }
secret   { "variables":{"a":{"choices":[2,3,4]},"b":{"choices":[3,5,6]}}, "expected":"3*a*x^2 + 2*b*x - 5",
           "domain":"real", "plus_constant":false }
response { "expression":"9x^2 + 10x - 5" }
```
`domain`: `real` o `positive`. `plus_constant: true` acepta la constante de integración. Un error de escritura devuelve `422 EXPRESSION_SYNTAX` y **no consume el intento**. No se exige una forma particular (factorizada, simplificada) salvo que el enunciado lo pida y se agregue `required_form`.

### 2.15 `branched_clinical` — caso clínico
```json
prompt {
  "patient":{"summary_html":"Mujer de 64 años…","vitals":{"PA":"90/60","FC":112}},
  "stages":[
    {"id":"tests","type":"tests","min_orders":1,"max_orders":3,
     "tests":[{"id":"e1","label":"ECG de 12 derivaciones"},{"id":"e2","label":"Troponina I"},{"id":"e3","label":"Ecografía abdominal"}]},
    {"id":"decision","type":"single","stem_html":"¿Cuál es la conducta?","options":[…]} ] }
secret {
  "test_results":{"e1":{"html":"Supradesnivel ST en II, III, aVF","asset_id":"uuid"}},
  "essential_tests":["e1"], "harmful_tests":[],
  "decision":{"correct":"o1"},
  "weights":{"tests":0.3,"decision":0.7} }
response { "ordered":["e1"], "decision":"o1" }
```
- **El servidor controla las etapas.** No acepta una decisión sin los exámenes mínimos (`409 STAGE_INCOMPLETE`).
- El resultado de un examen **no está en el `prompt`**: se entrega al pedirlo con `POST …/events` y queda registrado. `response.ordered` se reconstruye en el servidor.
- Pedir todos los exámenes no es gratis: cada uno innecesario resta 0.1 a la parte de exámenes, con mínimo 0.
- Opciones decisivas y explicación requieren revisión por un médico distinto del autor.
- Todos los casos muestran: "Material educativo. No reemplaza guías clínicas vigentes".

---

## 3. Qué se revela y cuándo

| Dato | Autoaprendizaje y lección | Examen, simulacro, reto, duelo |
|---|---|---|
| Pistas, tutor, capas reveladoras | Sí, marcan `hints_used` | No |
| Correcto o incorrecto | Al responder | Según `review_json` |
| Feedback del distractor | Al fallar | Según `review_json` |
| Clave y explicación | Al cerrar el ítem | Según `review_json` |
| Reintento | 1 | No |

En un primer fallo de autoaprendizaje se entrega la pista y el feedback del distractor elegido, pero **no cuál era la correcta**.

**Segunda oportunidad** en academias y centros: `docs/27` §6.2. La respuesta trae `retry`, `hint` y las opciones descartadas, nunca la correcta.

## 4. Interfaz

- Pantalla dividida desde 1024 px: escena a la izquierda y acción a la derecha. Debajo de ese ancho, una columna con el botón de comprobar siempre visible.
- Toda acción de arrastre tiene su equivalente: tocar la ficha y luego el destino, o teclado (Tab, Espacio, flechas).
- Correcto e incorrecto se distinguen con icono y texto, no solo con color.
- Los resultados se anuncian a lectores de pantalla (`aria-live="polite"`).
- Áreas táctiles de 44 px como mínimo.
- Tras responder, el botón cambia una sola vez y queda bloqueado mientras se envía.

## 5. Formato de importación

**`.xlsx` y `.csv`** (UTF-8, separador `,` o `;`). Ejemplo en `fixtures/preguntas_ejemplo.csv`.

| Columna | Obligatoria | Contenido |
|---|:-:|---|
| `tipo` | Sí | `single`, `multi`, `tf`, `drag_words`, `order`, `match`, `parametric_num` |
| `tema`, `nivel` | Sí | Título exacto del tema; 1 a 5 |
| `enunciado` | Sí | Texto. En `drag_words`, con `[corchetes]` |
| `opcion_a` … `opcion_f` | Según tipo | En `match`: `izquierda => derecha`. En `drag_words`: distractores |
| `correcta` | Según tipo | `B`, `A,C`, `V` o `F`. En `order`, las opciones van en el orden correcto |
| `feedback_a` … `feedback_f` | No | Diagnóstico por opción |
| `pista`, `explicacion` | No / Sí | |
| `imagen` | No | Nombre del archivo incluido en un `.zip` |
| `variables`, `formula`, `tolerancia` | `parametric_num` | `a=10\|20\|25;b=100..400/50`, `a*b/100`, `0.01` |

**`.docx`:** preguntas numeradas, opciones `A)` a `F)`, y líneas `RESPUESTA:`, `TEMA:`, `NIVEL:`, `PISTA:` y `EXPLICACIÓN:`. Las imágenes quedan en la pregunta donde aparecen. Las ecuaciones de Word se convierten a LaTeX; si no es posible, la fila queda con aviso.

**Moodle XML:** `multichoice`, `truefalse`, `matching`, `numerical`, `shortanswer`, `essay`, `cloze`, `ddwtos` y `gapselect`. Las calculadas (`calculated*`) aparecen en el informe como no convertidas. Ejemplo en `fixtures/moodle_ejemplo.xml`. Los tipos no soportados aparecen en el informe, nunca se omiten en silencio.

Límites: 50 MB y 1,000 preguntas por archivo. Los archivos XML se leen sin entidades externas. Una celda que empieza con `=`, `+`, `-` o `@` se trata como texto y se protege al exportar.
