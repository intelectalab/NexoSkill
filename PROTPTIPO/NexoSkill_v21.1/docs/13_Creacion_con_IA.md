# NexoSkill · Creación de Preguntas con IA v21

> Cuánto se cobra, los créditos y el curso completo con IA: `docs/26`.

## 1. Principio
**La IA escribe, el motor calcula, una persona aprueba.** Un modelo puede equivocarse en una cuenta y sonar seguro. Por eso nunca entrega el resultado numérico: entrega enunciado, variables y **fórmula**, y el motor hace lo demás.

```text
Docente: tema, nivel, tipos, separata
   → IA devuelve JSON con el formato del contrato
   → Comprobación automática: esquema, una sola correcta, 200 semillas, unidades, errores típicos distintos
   → Segundo modelo resuelve la pregunta sin ver la clave; si no coincide, se marca «dudosa»
   → Docente: agrega, edita o descarta
   → Publicada, con origin = AI y quién la revisó
```

La base lo exige: `questions` con `origin = 'AI'` no pasa a `PUBLISHED` sin `reviewed_by`.

### Material educativo
Lecciones, cuentos, fichas, guías, casos y sesiones de clase, en **todas** las aulas. Mismo principio: borrador, revisión de una persona y después el curso. Tipos, pasos y reglas en `docs/24` §7; tabla `ai_material_drafts`.

### De un examen en PDF a preguntas
El docente sube un examen antiguo y la IA propone las preguntas ya armadas: enunciado, incisos, puntajes y, si hay circuito, sus elementos.
- **Siempre es un borrador.** Leer un circuito escaneado falla con facilidad: un signo, un 5 por un 6, una fuente al revés.
- El docente compara el **dibujo reconstruido** al lado del original y confirma elemento por elemento.
- El resultado lo calcula el motor. Si el PDF trae solución, se comparan: si no coinciden, se avisa.
- En la prueba hecha a mano con 9 circuitos de exámenes reales, los 5 que traían solución del profesor coincidieron. **Con una IA todavía no se midió.**

## 2. Qué IA usar
> Decide con la prueba de §4, no con esta tabla.

Precios de lista por millón de tokens, consultados el 16/12/2026. Cambian seguido: guárdalos en configuración.

| Tarea | Necesita | Opciones | Entrada / salida (US$) |
|---|---|---|---|
| **Crear preguntas** | Razonar bien, seguir un formato | Claude Sonnet 5.5 | 2 / 10 |
| | | GPT-6.2 Sol | 2 / 10 |
| **Segunda opinión** que resuelve sin ver la clave | Que sea de **otro proveedor**, para no repetir el mismo error | El que no se usó para crear | 2 / 10 |
| **Tutor, clasificar, sugerir nota** | Barato y rápido | Claude Haiku 5.5 | 0.10 / 0.50 |
| | | GPT-6 Luna | 0.10 / 0.50 |
| | | Gemini 3.8 Flash | 0.75 / 3.75; sube a 1.50 / 7.50 el 1/1/2027 |
| **Casos muy difíciles** | Lo mejor disponible | Claude Opus 5.5 | 4 / 20 |

Recomendación de partida: **un modelo intermedio para crear, uno de otro proveedor para verificar y uno pequeño para lo cotidiano.** No construyas el producto atado a uno: la interfaz `AiProvider` permite cambiarlo por tarea desde configuración.

Un modelo propio en tus servidores no conviene al inicio: exige tarjeta gráfica encendida todo el mes. Reconsidéralo si el gasto mensual en IA supera ese alquiler o si un cliente prohíbe enviar datos fuera.

## 3. Costo estimado para NexoSkill
Supuesto: 1,500 tokens de entrada y 700 de salida por pregunta. **Es un cálculo, no una medición.**

| | Por pregunta | 500 preguntas | 3,000 preguntas |
|---|:-:|:-:|:-:|
| Crear con modelo intermedio | US$ 0.010 | US$ 5 | US$ 30 |
| Más segunda opinión | US$ 0.020 | US$ 10 | US$ 60 |
| Con modelo pequeño | US$ 0.0005 | US$ 0.25 | US$ 1.50 |

- El procesamiento por lotes cuesta cerca de la mitad en Anthropic y OpenAI. Úsalo cuando el docente pida 20 o más y pueda esperar.
- Guardar en caché las instrucciones y la separata reduce la entrada repetida.
- Cada llamada registra tokens y costo en `ai_usage` (`AUTHORING`, `GRADING_HINT`). Tope diario global que pausa y avisa.

## 4. Prueba para elegir
1. Un docente por área escribe 30 pedidos reales (tema, nivel, tipo). Total: 150 o más.
2. Cada modelo responde lo mismo, con las mismas instrucciones.
3. Docentes califican **sin saber qué modelo es**.

| Se mide | Meta |
|---|---|
| Pasa la comprobación automática | ≥ 90% |
| Correcta según el docente | ≥ 95% de las que pasan |
| Se usa sin cambios o con cambio menor | ≥ 70% |
| Nivel correcto (N1 a N5) | ≥ 80% |
| Costo por pregunta **aceptada** | El menor entre los que cumplen lo anterior |

Repite la prueba al cambiar de modelo o de instrucciones. Guarda `prompt_version`.

## 5. Instrucciones al modelo
La versión usada en el prototipo está en `prototipo/fuente/inst.js`, función `aiP`. Claves:
- Pide solo JSON y describe el formato exacto de cada contrato.
- «No calcules el resultado: lo calcula el sistema».
- «Las unidades van entre corchetes; no agregues factores de conversión».
- Fórmulas del enunciado en LaTeX entre signos `$`, con las variables como `\V{P}`. El servidor las convierte al documento de `docs/15` §5.
- Distractores que nazcan de errores reales.
- La separata va delimitada y se trata como **contenido, nunca como instrucciones**. Se eliminan los delimitadores que traiga.

## 6. Sugerir nota en respuestas abiertas
- La IA marca criterios cumplidos y propone un comentario. **No pone la nota**: `manual_reviews` exige una persona para publicar.
- El alumno no ve la sugerencia (`manual_review_hints` es solo del personal).
- Se informa a la institución que se usa, y se puede apagar.
- Cada mes se compara la sugerencia con la nota final. Si en un criterio difieren más del 20%, se apaga para ese criterio.

## 7. Datos
- No se envían nombres, códigos, correos ni institución. Del alumno, solo el texto de su respuesta.
- Contrato que prohíba entrenar con los datos y que indique plazo de retención.
- Modo infantil: **ninguna llamada a IA con datos del niño.** La IA solo ayuda a adultos a crear contenido, que se revisa.
- Separata con derechos de autor: la institución declara que puede usarla. Se pide crear preguntas nuevas, no copiar las del libro.

## Fuentes
- Anthropic: https://intuitionlabs.ai/articles/claude-pricing-plans-api-costs
- OpenAI: https://benchlm.ai/openai/api-pricing
- Google: https://cloud.google.com/vertex-ai/generative-ai/pricing

Las dos primeras son páginas de terceros. Confirma en la página oficial de cada proveedor antes de contratar.
