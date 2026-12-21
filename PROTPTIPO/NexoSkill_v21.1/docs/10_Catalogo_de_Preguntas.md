# NexoSkill · Catálogo de Preguntas v21

Los **62 tipos** de la galería se construyen con **53 contratos**: algunos contratos dan dos o tres tipos. Los 57 primeros y sus 51 contratos ya están en el prototipo; los tipos 58 a 62 y sus 2 contratos nuevos son de la v21.1 y todavía no existen en ninguna parte. Las filas de `question_kinds` son la fuente de verdad; este documento las explica.

## 1. Categorías de consumo

| Categoría | Qué pasa | Qué gasta | Desde |
|---|---|---|---|
| **Esencial** | El navegador muestra; el servidor compara | Casi nada | Inicial |
| **Visual** | Dibujos, gráficos, 3D y escenas, que se dibujan en el equipo del alumno | Transferencia de archivos | Inicial |
| **Cálculo** | El servidor genera valores, convierte unidades o comprueba álgebra | Procesador | Profesional |
| **Voz y revisión** | Audio guardado y respuestas largas con cola de revisión | Almacenamiento y trabajo del docente | Profesional |
| **IA** | Crear preguntas, sugerir notas, tutor | Costo por uso del proveedor | Business |

**Dato clave para vender:** el 3D y los gráficos parecen pesados, pero corren en el equipo del alumno. Lo que encarece el servicio es la **IA** y la **cantidad de alumnos rindiendo a la vez**. Por eso cada plan tiene además `max_concurrent_exam_takers`: 50, 100, 200 y 500 (el uso previsto es de 200 como máximo; validar con pruebas de carga).

Reglas:
- `EntitlementService` comprueba `plan_cost_categories` al **crear** una pregunta y al **publicar** una evaluación, no al rendirla. Si una institución baja de plan, lo ya publicado termina su periodo.
- El docente ve el tipo bloqueado con candado, el plan que lo incluye y una vista de prueba. El alumno nunca ve un candado.
- Mover un tipo o una categoría es cambiar una fila.

## 2. Los 62 tipos

| # | Tipo que ve el docente | Contrato | Categoría | Califica | En examen | Con formulario |
|:-:|---|---|---|---|:-:|:-:|
| 1 | Opción única | `single` | Esencial | Servidor | Sí | Sí |
| 2 | Verdadero o falso | `tf` | Esencial | Servidor | Sí | Sí |
| 3 | Varias respuestas | `multi` | Esencial | Servidor | Sí | Sí |
| 4 | Relacionar | `match` | Esencial | Servidor | Sí | Sí |
| 5 | Ordenar | `order` | Esencial | Servidor | Sí | Sí |
| 6 | Completar espacios | `drag_words` | Esencial | Servidor | Sí | Sí |
| 7 | Respuesta abierta | `essay` | Voz y revisión | Docente | Sí | Sí |
| 8 | Respuesta numérica | `numeric` | Esencial | Servidor | Sí | Sí |
| 9 | Respuesta corta | `short_text` | Esencial | Servidor | Sí | Sí |
| 10 | Lectura con preguntas | `reading` | Esencial | Servidor | Sí | Sí |
| 11 | Escuchar y elegir | `audio_single` | Voz y revisión | Servidor | Sí | Sí |
| 12 | Dictado | `dictation` | Voz y revisión | Servidor | Sí | Sí |
| 13 | Conversación | `audio_dialog` | Voz y revisión | Servidor | Sí | Por construir |
| 14 | Fórmula | `symbolic` | Cálculo | SymPy | Sí | Sí |
| 15 | Paso a paso | `stepwise` | Cálculo | SymPy | Sí | Por construir |
| 16 | Balanza | `balance` | Visual | Servidor | Sí | Por construir |
| 17 | Pintar partes | `paint_parts` | Visual | Servidor | Sí | Por construir |
| 18 | Mover una curva | `curve_drag` | Visual | Servidor | Sí | Por construir |
| 19 | Recta tangente | `tangent` | Visual | Servidor | Sí | Por construir |
| 20 | Armar la caja | `slider_lab` | Visual | Servidor | Sí | Por construir |
| 21 | Tocar el dibujo | `hotspot` | Visual | Servidor | Sí | Por construir |
| 22 | Tocar los latidos | `trace_mark` | Visual | Servidor | Sí | Por construir |
| 23 | Escuchar el corazón | `audio_single` | Voz y revisión | Servidor | Sí | Por construir |
| 24 | Medir en el trazo | `trace_measure` | Visual | Servidor | Sí | Por construir |
| 25 | Caso clínico | `branched_clinical` | Visual | Servidor | Sí | Por construir |
| 26 | Escalera segura | `slider_lab` | Visual | Servidor | Sí | Por construir |
| 27 | Clasificar | `drag_classify` | Esencial | Servidor | Sí | Sí |
| 28 | Marcar palabras | `mark_words` | Esencial | Servidor | Sí | Sí |
| 29 | Crucigrama | `crossword` | Esencial | Servidor | Sí | Sí |
| 30 | Sopa de letras | `wordsearch` | Esencial | Servidor | Sí | Sí |
| 31 | Memoria de conceptos | `memory_pairs` | Esencial | Servidor | No | Sí |
| 32 | Tarjetas que vuelven | `recall_cards` | Esencial | Servidor | No | Sí |
| 33 | Contrarreloj | `time_attack` | Esencial | Servidor | No | Por construir |
| 34 | Decisiones con consecuencias | `branched_story` | Visual | Servidor | No | Por construir |
| 35 | Escena con pausas | `paused_scene` | Visual | Servidor | No | Por construir |
| 36 | Encuentra en la imagen | `hotspot` | Visual | Servidor | Sí | Por construir |
| 37 | Antes y después | `compare_slider` | Visual | Servidor | Sí | Por construir |
| 38 | Línea del tiempo | `timeline` | Esencial | Servidor | Sí | Sí |
| 39 | Armar el gráfico | `build_chart` | Visual | Servidor | Sí | Sí |
| 40 | Hablar | `speak` | Voz y revisión | Servidor | No | Sí |
| 41 | Número con unidad | `quantity` | Cálculo | Servidor | Sí | Sí |
| 42 | Valor y unidad separados | `quantity` | Cálculo | Servidor | Sí | Sí |
| 43 | Problema por etapas | `multi_stage` | Cálculo | Servidor | Sí | Sí |
| 44 | Opciones con errores típicos | `param_single` | Cálculo | Servidor | Sí | Sí |
| 45 | Fórmula con varias letras | `symbolic` | Cálculo | SymPy | Sí | Sí |
| 46 | Integral con constante | `symbolic` | Cálculo | SymPy | Sí | Sí |
| 47 | Matriz | `matrix` | Cálculo | Servidor | Sí | Por construir |
| 48 | Raíces y números complejos | `value_set` | Cálculo | Servidor | Sí | Por construir |
| 49 | Relacionar con gráficos | `match_chart` | Visual | Servidor | Sí | Por construir |
| 50 | Verdadero o falso con caso | `param_tf` | Cálculo | Servidor | Sí | Por construir |
| 51 | Dibujar el diagrama | `diagram_draw` | Visual | Servidor | Sí | Por construir |
| 52 | Superficie en 3D | `surface_3d` | Visual | Servidor | Sí | Por construir |
| 53 | Desarrollo paso a paso | `worked_solution` | Voz y revisión | Docente | Sí | Sí |
| 54 | Circuito con incisos | `multi_part` | Cálculo | SymPy | Sí | Sí |
| 55 | Escribir y graficar f(t) | `multi_part` | Cálculo | SymPy | Sí | Sí |
| 56 | Función que cumple una ecuación | `multi_part` | Cálculo | SymPy | Sí | Sí |
| 57 | Intervalo | `multi_part` | Cálculo | SymPy | Sí | Sí |
| 58 | Serie numérica | `numeric` | Esencial | Servidor | Sí | Por construir |
| 59 | Analogía | `single` | Esencial | Servidor | Sí | Por construir |
| 60 | **Serie de figuras** | `figure_series` | Visual | Servidor | Sí | Por construir |
| 61 | **Matriz lógica** | `logic_matrix` | Visual | Servidor | Sí | Por construir |
| 62 | Atención y percepción | `time_attack` | Esencial | Servidor | No | Por construir |

**Los tipos 58 a 62 son nuevos de la v21.1** y los construye P43 (`docs/28` §4.5). Cubren razonamiento matemático y psicotécnicos de oposiciones, que el catálogo anterior no contemplaba. Tres usan contratos que ya existen; `figure_series` y `logic_matrix` son contratos nuevos, porque su contenido se genera desde una regla y no es una imagen fija.

Tres contratos heredados no aparecen como tarjeta propia: `parametric_num` (numérica con variables sin unidad), `image_overlay` (imagen con capas) y `equation_builder` (armar una expresión).

**«Por construir»** significa que el prototipo muestra el tipo funcionando, pero el docente todavía no tiene un formulario para crear los suyos. En el producto, **todos** necesitan formulario (P08).

## 3. Contratos nuevos

Los 15 contratos originales están en `docs/03` §2. Estos 36 se suman y siguen las mismas reglas: lo secreto nunca viaja, los `id` son neutros y la fracción va de 0 a 1.

| Contrato | `prompt` (viaja) | `secret` (no viaja) | `response` | Puntaje parcial |
|---|---|---|---|---|
| `essay` | `min_words`, `max_words`, criterios visibles | `criteria:[{id,text,points}]`, `model_answer` | `text` | Suma de criterios cumplidos. La pone el docente |
| `numeric` | — | `value`, `tolerance` | `value` como texto; acepta coma, fracción y notación científica | Todo o nada |
| `short_text` | `max_length` | `accepted:[…]`, `case_sensitive`, `accent_sensitive` | `text` | Todo o nada. Ignora espacios dobles y, por defecto, mayúsculas y tildes |
| `reading` | `passage_html`, `questions:[{id,kind,…}]` | clave por pregunta | `answers:{q1:…}` | Promedio de las preguntas |
| `audio_single` | `audio_asset_id`, `max_plays`, opciones | `correct`, transcripción | `selected` | Todo o nada |
| `dictation` | `audio_asset_id`, `max_plays` | `text` | `text` | Palabras correctas en orden ÷ total |
| `audio_dialog` | `audio_asset_id`, `questions` | clave por pregunta, transcripción | `answers` | Promedio de las preguntas |
| `stepwise` | `equation`, `variable` | `solution` | `lines:[…]` | Todo o nada. Se revisa que cada línea conserve la solución y se señala la primera que no |
| `balance` | `left`, `right` (cajas y pesas) | `solution` | `value` | Todo o nada |
| `paint_parts` | `parts` | `needed` | `painted:[…]` | Todo o nada; importa la cantidad, no cuáles |
| `curve_drag` | familia de curva, ejes, paso | `h`, `v`, `c` | `h`, `v`, `c` | Parámetros correctos ÷ total |
| `tangent` | función, rango | `x`, `tolerance` | `x` | Todo o nada |
| `trace_mark` | trazo, duración | `peaks:[…]`, `tolerance_s` | `marks:[…]` | (Aciertos − marcas de más) ÷ total |
| `trace_measure` | trazo, escala | intervalo, `tolerance` | `from`, `to` | Todo o nada |
| `crossword` | cuadrícula vacía, pistas | letras | `cells:{…}` | Palabras completas ÷ total |
| `wordsearch` | cuadrícula, pistas | posiciones | `found:[{from,to}]` | Palabras ÷ total |
| `memory_pairs` | tarjetas barajadas por el servidor | parejas | `moves` | Completa al terminar; solo repaso |
| `recall_cards` | `front` | `back` | `known` por tarjeta | Sin nota; alimenta el repaso espaciado |
| `time_attack` | operación y nivel inicial | resultados | una respuesta por petición | Aciertos; el servidor adapta la dificultad y lleva el tiempo |
| `branched_story` | nodo actual y opciones | grafo, consecuencias, finales buenos | `option`, por paso | Final bueno = 1. El servidor entrega nodo por nodo |
| `paused_scene` | escena, pausas | clave por pausa | respuesta por pausa | Promedio de las pausas |
| `compare_slider` | dos imágenes, opciones | `correct` | `selected` | Todo o nada |
| `timeline` | hechos, rango | `years`, `tolerance` | `years:{…}` | Hechos ubicados ÷ total |
| `build_chart` | texto con datos, escala | `values` | `values` | Barras correctas ÷ total |
| `speak` | `text`, idioma | `text` | transcripción del navegador | Palabras reconocidas ÷ total. Orientativo: solo práctica |
| `quantity` | plantilla, `unit_mode` (junto o separado), unidades ofrecidas | variables, fórmula, unidad base, tolerancia, cifras, errores típicos | `value`, `unit` | Todo o nada. Unidad faltante: se avisa y **no consume intento** |
| `multi_stage` | plantilla, etapas visibles | fórmula por etapa, dependencias | `stages:[{value,unit}]` | Etapas correctas ÷ total; la mitad si el procedimiento es correcto con un valor anterior errado |
| `multi_part` | enunciado, circuito con valores ya elegidos, incisos | clave por inciso | `parts:{p1:…}` | Suma de puntos por inciso; cada tipo tiene su nota parcial. Ver `docs/16` §2 |
| `param_single` | plantilla, opciones ya calculadas | variables, fórmula correcta, una fórmula por distractor | `selected` | Todo o nada. Opciones que coinciden se regeneran |
| `matrix` | filas, columnas, encabezados | valores, tolerancia | `cells` | Casillas correctas ÷ total |
| `value_set` | cantidad de valores | valores reales o complejos, tolerancia | `values` en cualquier orden | Valores correctos ÷ total, sin repetir |
| `match_chart` | textos y gráficos | `pairs` | `pairs` | Parejas ÷ total |
| `param_tf` | plantilla, afirmación | variables, condición | `value` | Todo o nada |
| `diagram_draw` | viga, puntos editables, escala | valores por punto, tolerancia | `values` | Puntos correctos ÷ total |
| `surface_3d` | ecuación paramétrica dibujable, opciones | `correct` | `selected` | Todo o nada |
| `worked_solution` | `min_lines`, resultado final opcional | criterios, modelo, resultado | `lines_tex:[…]`, `final` | Suma de criterios. El resultado final sí se comprueba solo |

### Reglas de cálculo para ingeniería
- **Variables:** `P = 10..60 paso 5 [kN]` (rango), `fy = 250, 345 [MPa]` (lista), `M = P*L/4` (cálculo) o `a < L/2` (condición). Se prueban 200 semillas antes de publicar.
- **Unidades:** cada magnitud se guarda en unidades base del SI con sus dimensiones. `12.5 kN`, `12500 N` y `12.5 kN` con coma valen lo mismo. Una unidad de otra dimensión es error; un factor de 10³ produce el mensaje «revisa la conversión».
- **Temperaturas:** °C y K no son proporcionales. Se trabaja en K y se prohíbe convertir °C por factor.
- **Errores típicos:** cada fórmula equivocada que escribe el docente genera un distractor y un mensaje. Si coincide con la correcta para esa semilla, se descarta.
- **Etapas:** si un paso falla, los siguientes se evalúan también con el valor del alumno (error arrastrado) y valen la mitad.
- **Simbólico con varias letras:** la equivalencia la decide `referencia/math_evaluator.py`, ampliado a las letras declaradas en la pregunta. Nunca `eval` ni `sympify`.
- La implementación de referencia está en `prototipo/fuente/ing.js`. Es JavaScript de navegador: sirve para entender el comportamiento, **no para copiar al servidor**. En producción calcula el servidor.

## 4. Equivalencia con Wiris

Los exámenes de Wiris **no se importan**: se construyen aquí con las mismas posibilidades. El editor está en `docs/15`.

| Lo que usa el docente en Wiris | Aquí |
|---|---|
| Respuesta corta con fórmula | `symbolic`, `quantity` |
| Incrustadas (cloze) | `drag_words`, `multi_stage` |
| Opción múltiple con valores aleatorios | `param_single` |
| Emparejamiento con gráficos | `match_chart` |
| Verdadero o falso con datos | `param_tf` |
| Ensayo con fórmulas | `worked_solution` |
| Gráficos 2D y 3D | `curve_drag`, `diagram_draw`, `surface_3d` |
| Tolerancia, cifras y unidades | Propiedades de `quantity` |
| Algoritmo en CalcMe | Bloque de variables. Ver `docs/15` |

**No cubierto todavía:** graficar una función libre escrita por el alumno, escritura a mano alzada y álgebra con matrices simbólicas.
