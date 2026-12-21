# NexoSkill · Problemas de Examen: circuitos, incisos y ecuaciones diferenciales v21

Sale de material real de un curso universitario de ingeniería: una práctica calificada, cinco problemas de examen parcial resueltos a mano y tres clases de ecuaciones diferenciales.

## 1. Qué trae ese material y cómo se resuelve aquí

| Lo que se repite | Aquí |
|---|---|
| Un circuito dibujado con 10 a 25 elementos y fuentes dependientes | El docente lo **dibuja tocando puntos**. Cada valor puede ser fijo, un rango o una lista |
| La respuesta sale de resolver mallas | La calcula el **motor de circuitos**. El docente no escribe la fórmula |
| Incisos con puntaje: a) 3 puntos, b) 2 puntos | Tipo **`multi_part`**: cada inciso tiene su tipo y su puntaje |
| «Determine analítica y gráficamente» | Un inciso pide **f(t)** y otro la **gráfica**, arrastrando inicio, final y τ |
| La solución es una función, no un número | Inciso **«función que cumple una ecuación»**: se reemplaza en la ecuación |
| Intervalos de convergencia | Inciso **intervalo**, con extremos incluidos o no |
| El profesor califica el procedimiento | **Tarea** con el desarrollo en papel, junto a la corrección automática |

### Comprobado contra las soluciones del profesor
El motor resolvió los cinco problemas del parcial y **coincide en todos** con los resultados escritos a mano, con las diferencias normales de redondeo. Los cuatro de la práctica calificada no traían solución: el motor en JavaScript y el de Python, escritos por separado, dan lo mismo.

| Problema | Resultado |
|---|---|
| Parcial, unidad III n.° 3 | v(t) = 21.6 + 10.26 e^(−0.0579t) V · i(t) = −0.1876 e^(−0.0579t) A |
| Parcial n.° 5 | vo(t) = 8e^(−2.5t) + 1.6 − 9e^(−5t) V |
| Parcial n.° 2 | Rv = 32.5 kΩ · error = 1.099% |
| Parcial, unidad II n.° 2 | I = 10.686 A, con fusible de 1.5 Ω |
| Práctica n.° 1 | Vab = −3.671 V · Rth = 3.261 Ω |
| Práctica n.° 2 | Pmáx = 59.76 W, con RL = 2.992 Ω |
| Práctica n.° 3 | v(t) = −1.179 e^(−6.5t) V · i(t) = 0.2308 + 0.0907 e^(−6.5t) A |
| Práctica n.° 4 | i(t) = −46.67 + 13.33 e^(−1.538t) A · v(t) = 13.33 + 17.78 e^(−t) V · io(t) = 24 + 10.67 e^(−t) − 9.231 e^(−1.538t) A |

**Dos detalles para avisar al docente**
- En el enunciado escaneado del fusible se lee 1.6 Ω o 1.5 Ω; la solución usa **1.5 Ω**.
- La clase de series da 2 < x < 4 para Σ (x−3)ⁿ/n. Los extremos no se analizan ahí: en **x = 2 también converge**, así que el intervalo completo es [2, 4).

## 2. Contrato `multi_part`

```json
{ "kind":"multi_part",
  "prompt": { "statement": {"type":"doc"}, "circuit": {"elements":[], "terminals":{}},
              "parts":[ {"id":"p1","type":"quantity","label":"a) Voltaje de Thévenin","points":2.5,"unit_hint":"V"},
                        {"id":"p2","type":"time_function","label":"b) v(t)","points":2},
                        {"id":"p3","type":"curve","label":"Gráfica","points":1,"axis":{"t_max":100,"y_min":0,"y_max":50,"step":1}} ] },
  "secret": { "parts": { "p1":{"value":-3.671,"tolerance":0.01,"depends":null},
                         "p2":{"terms":[[21.6,0,0,"cos"],[10.262,-0.0579,0,"cos"]]},
                         "p3":{"from":"p2"} } } }
```

| `type` | El alumno | Se corrige así | Nota parcial |
|---|---|---|---|
| `quantity` | Número con unidad | Unidades equivalentes y tolerancia | Mitad si está bien hecho con un valor anterior errado |
| `time_function` | f(t) | 49 puntos entre 0 y 6τ; error máximo de 1.2% del mayor valor | Un tercio por inicio, final y rapidez |
| `curve` | Arrastra 3 puntos | Cada uno por separado | Un tercio por punto. Mitad si coincide con la f(t) que escribió |
| `expression` | Expresión con letras | Equivalencia (`math_evaluator.py`) | No; mensaje si es un error típico |
| `satisfies` | Función | Se reemplaza en la ecuación y en las condiciones (`equation_checker.py`) | Mitad si cumple la ecuación pero no una condición |
| `interval` | `[2, 4)`, `2 <= x < 4` o `\|x−3\| < 1` | Extremos e inclusión | Mitad si solo falla la inclusión |
| `choice` | Elige | Directa | No |

- `unit_hint` es opcional. Si el docente no lo activa, el alumno debe saber la unidad.
- Un inciso vacío vale cero y **no anula** los demás.
- El circuito que viaja al alumno lleva los **valores ya elegidos**, nunca los rangos ni las respuestas.

## 3. Motor de circuitos
`referencia/circuit_solver.py`, probado. Corre en el servicio de SymPy.

- **Método:** análisis nodal modificado. Resistencias, condensadores, bobinas, interruptores, fuentes independientes, senoidales y las cuatro dependientes.
- **Thévenin:** fuente de prueba de 1 A, que sirve también con fuentes dependientes.
- **Transitorios:** Laplace exacto, de cualquier orden con polos exactos. El estado en 0⁻ se obtiene partiendo de un circuito descargado que estuvo mucho tiempo así: de ese modo reparte bien el voltaje entre condensadores en serie y la corriente entre bobinas en paralelo. Si el problema da condiciones iniciales, usa esas.
- **Cuándo se ejecuta:** al **generar la versión** del alumno, no al calificar. Tardó entre 0.1 y 0.7 s por problema en la máquina de prueba. Por eso las versiones de un examen se preparan **antes** de que abra: 200 alumnos × 4 problemas son 800 cálculos en cola.
- **Se descarta** una versión si: no hay solución única, Rth no es positiva, un resultado es casi cero o la respuesta crece sin límite. Al publicar se prueban 40 y se avisa qué proporción se descarta.
- Límite: 40 elementos.

El prototipo (`circ.js`) usa un método numérico y llega hasta **segundo orden**.

## 4. Dibujar el circuito
Prototipo → *Ver como docente → Crear pregunta → Problema con incisos*. En **«Empezar desde»** están los problemas de los exámenes, listos para cambiar.

1. Elige un elemento y toca dos puntos de la cuadrícula.
2. Toca el elemento para ponerle nombre, valor y sentido. Puedes marcar su voltaje (+ y −) o su corriente (flecha).
3. En una fuente dependiente, elige **de qué elemento depende**.
4. Coloca los bornes **a** y **b** si vas a pedir Thévenin.
5. Agrega incisos. «Lo calcula el circuito» no pide fórmula.

Formato guardado: `[tipo, nombre, [x,y] del +, [x,y] del −, valor, opciones]`. Dos elementos se conectan si comparten un punto o si un cable pasa por él. Es el mismo dato para dibujar y para calcular: **el dibujo no puede contradecir a la respuesta**.

**Falta en el prototipo:** mover un elemento ya puesto, deshacer y girar etiquetas. En el producto van en P08.

## 5. Ecuaciones diferenciales
- El docente escribe la ecuación como `y'' - x*y' = 0` o `ux = 4*uy`, las condiciones separadas por punto y coma, y **una** solución.
- Al guardar, el sistema comprueba que esa solución cumpla la ecuación. Si no, no deja publicar.
- Al corregir se deriva la función del alumno y se reemplaza. Vale cualquier forma correcta.
- Sin condiciones, la respuesta debe llevar las constantes que el docente indicó.

**Lo que no se corrige solo:** una demostración, un desarrollo de serie infinita escrito con Σ, o una solución dada como serie de Fourier completa. Para eso se pide el coeficiente bₙ, los primeros términos, o la foto.

## 6. Desarrollo en papel
- Se activa por evaluación (`assessments.require_work_photo`). Viene activo al elegir «En casa».
- El alumno sube hasta 6 fotos por pregunta durante el examen (`submission_work_files`). Al entregar, llegan a una **Tarea** del curso, con la escala que elija el docente: base 10, base 20 o letras. Ver `docs/17` §5.
- **La foto no cambia la nota del examen.** Son dos notas.
- Da un margen de 10 minutos tras el cierre **solo para subir fotos**, sin poder cambiar respuestas.
- Un menor necesita consentimiento `PHOTO_UPLOAD`. Retención: según el reglamento de la institución; por defecto, un año.

## 7. Material de demostración
Los problemas de muestra se usan **solo como demo**, sin nombrar la universidad ni a los profesores. Cambiar los números no cambia quién los escribió: **antes de venderlos como banco de preguntas**, consigue autorización por escrito o reemplázalos por propios. Cada pregunta guarda su origen y licencia.

## 8. Pruebas de aceptación
1. Los 9 problemas de circuitos dan los valores de §1 en el servicio y en la pantalla.
2. 200 versiones de cada uno: ninguna con Rth negativa, resultado casi cero o sin solución única.
3. Un docente dibuja el problema 2 de la práctica en menos de 10 minutos.
4. Las 13 respuestas de `equation_checker.py` pasan, y 50 más escritas por un docente del curso.
5. Con el motor caído, un examen ya preparado se rinde y se califica igual.
