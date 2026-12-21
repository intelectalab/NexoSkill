# NexoSkill · Editor de Preguntas v21

Objetivo: que un docente de ingeniería construya aquí lo que hoy construye con Wiris, sin saber LaTeX ni programar.

## 1. Qué editor se usa
No es uno solo. Wiris también combina varios (MathType para escribir, CalcMe para calcular, Graph para graficar).

| Para qué | En Wiris | Aquí | Licencia |
|---|---|---|---|
| Escribir el enunciado: texto, imágenes, tablas | Editor de Moodle | **TipTap 3** | MIT |
| Escribir fórmulas, docente y alumno | MathType | **MathLive 0.111** | MIT |
| Mostrar fórmulas | Imagen o MathML | **MathML**, que el navegador dibuja solo | — |
| Definir variables y calcular la respuesta | CalcMe | **Bloque de variables propio** + SymPy | BSD (SymPy) |
| Decir cuándo vale una respuesta | Opciones de validación | **Panel «Cómo se corrige»** | — |
| Gráficos que responde el alumno | Graph | **Componentes propios**: curva, diagrama, gráfico, 3D. Geometría libre: **JSXGraph** | MIT o LGPL |

**Costo de licencias: cero.** Todas permiten uso comercial. Conserva sus avisos de autoría.

### Por qué estos
- **TipTap** ya está en el código de Capacita360 (`PageEditor.tsx`, versión 3.31): el equipo lo conoce y se reutiliza.
- **MathLive** escribe la fórmula como se ve en el papel, funciona con teclado, celular y lector de pantalla, y entrega LaTeX. Es el componente más cercano a MathType con licencia libre.

### Descartados

| Opción | Por qué no |
|---|---|
| MathType y CalcMe | Son el costo que se quiere evitar |
| MathQuill | Su última versión publicada es 0.10.1-a y no trae teclado para celular |
| TinyMCE | Otro editor más cuando TipTap ya está, y su licencia cambia según el uso |
| Escribir LaTeX a mano | El docente no tiene por qué aprenderlo |
| KaTeX | No hace falta: el navegador ya dibuja MathML |

## 2. Pruébalo
Prototipo → *Ver como docente → Crear pregunta → Problema con variables y unidades → √x Insertar fórmula*. Como alumno, el mismo editor aparece en las preguntas de fórmula.

Código: `prototipo/fuente/estudio.js`.

**Diferencia con el producto:** el enunciado del prototipo usa un campo sencillo hecho a mano, que imita a TipTap para texto y fórmulas. No tiene negrita, tablas ni imágenes.

> **Desde la v21**, *Crear pregunta* empieza en una galería de tipos, con los básicos primero, y se abre también desde el cuestionario y el simulacro. `docs/27` §4 manda en eso; esta página sigue valiendo para cada formulario.

## 3. La pantalla: cinco partes en una página

| Parte | Qué hace el docente | Equivale en Wiris a |
|---|---|---|
| **Enunciado** | Escribe y toca **√x** para una fórmula. Los botones «Tus variables» la insertan sin escribir símbolos | Texto de la pregunta con `#a` |
| **Datos que cambian** | `P = 10..60 paso 5 [kN]`, una lista, un cálculo o una condición | Algoritmo con `random()` |
| **Resultado** | Una fórmula con las mismas letras. Dos o más resultados la vuelven un problema por etapas | Respuesta correcta |
| **Cómo se corrige** | Tolerancia, decimales, unidades, forma exigida, errores típicos con su mensaje | Opciones de validación |
| **Así la reciben** | Vista real, «Ver otra versión» y 200 versiones comprobadas | Probar esta pregunta |

**Dos modos.** *Sencillo*: elige el rango con controles y no escribe nada en código. *Avanzado*: el bloque de texto. Cambiar de modo no pierde datos. El prototipo tiene solo el avanzado: el sencillo está por construir.

**Problemas largos de examen**, con circuitos, incisos o ecuaciones diferenciales: `docs/16`.

## 4. Panel «Cómo se corrige»

| Opción | Detalle | En el prototipo |
|---|---|:-:|
| Equivalencia | Acepta `PL/4`, `0.25PL` o `P·L÷4` | ✓ |
| Forma exigida | Factorizada, desarrollada, simplificada, un solo radical | Factorizada y desarrollada |
| Tolerancia | Porcentaje, absoluta o por cifras significativas | Porcentaje |
| Unidades | Exigir, aceptar equivalentes, o pedir una en particular | Exigir y aceptar |
| Conjuntos | Raíces o autovalores en cualquier orden | ✓ |
| Constante de integración | Acepta cualquier C | ✓ |
| Errores típicos | Una fórmula equivocada y su mensaje | ✓ |
| Nota parcial | Por etapa, por casilla o por arrastre de error | ✓ |
| Regla propia | Condición sobre la respuesta: `r > 0 y r < L` | Por construir |

**No se incluye programación libre.** CalcMe permite escribir un programa; aquí no, por seguridad y porque pocos docentes la usan. Si un caso real no se resuelve con variables y reglas, anótalo: con 10 casos parecidos se diseña una opción nueva.

## 5. Cómo se guarda
El enunciado se guarda como **documento JSON de TipTap**, nunca como HTML libre:

```json
{"type":"doc","content":[{"type":"paragraph","content":[
  {"type":"text","text":"Halla el momento "},
  {"type":"formula","attrs":{"latex":"M=\\frac{\\V{P}\\V{L}}{4}"}},
  {"type":"text","text":" para "},
  {"type":"variable","attrs":{"name":"P"}}]}]}
```

- Dos nodos propios: `formula` (en línea o en bloque) y `variable`.
- El servidor valida el documento contra una lista cerrada de nodos, reemplaza las variables con la semilla del alumno y entrega HTML con MathML. **Las letras, rangos y fórmulas de respuesta no viajan.**
- Comandos LaTeX admitidos: lista cerrada. Se rechazan `\href`, `\url`, `\htmlData`, `\class`, `\style` e `\includegraphics`.
- Límite: 2,000 caracteres por fórmula y 50 fórmulas por pregunta.

## 6. De la fórmula visual al cálculo
```text
Alumno escribe en MathLive → LaTeX → texto lineal «(P*L)/(4)» → analizador de lista cerrada → SymPy
```
- La conversión ocurre **en el servidor**, a partir del LaTeX guardado. La del navegador (`x2l` en `estudio.js`) solo muestra «Se entiende: …» mientras escribe.
- Casos que deben probarse: `PL` son dos letras y `R_A` es una; `sin 2x` sin paréntesis; `\frac{1}{2}x^2`; raíz de índice n; coma decimal; potencias de expresiones negativas.
- Si no se entiende, se avisa y **no se consume el intento**.
- Integrales, límites y matrices simbólicas: se dibujan, pero no se califican solas. Sirven en el enunciado y en el desarrollo que revisa el docente.

## 7. En celular y accesibilidad
- En pantallas táctiles aparece el teclado matemático de MathLive. El del sistema no se abre encima.
- Siempre hay **«Escribir como texto»**, para quien prefiere el teclado o usa un lector de pantalla.
- El editor pesa cerca de 850 KB (unos 230 KB comprimido). Se carga solo cuando hay una pregunta que lo usa.
- Las tipografías se sirven desde el propio dominio, sin servicios externos.

## 8. Lo que Wiris hace y aquí no, al inicio
- Programar un algoritmo libre.
- Geometría con regla y compás: entra con JSXGraph, después de los gráficos propios.
- Reconocer escritura a mano.

**Química con estructuras moleculares salió del alcance** por decisión de la dirección del 17/12/2026 (`docs/28` §2). No se construye y no se ofrece.

Si alguna facultad depende de las tres que quedan, dilo antes de empezar P08. **La geometría con regla y compás es la más probable en pregrado: confírmala con los docentes de la UNI antes de cerrar el alcance de P08.**

## 9. Pruebas de aceptación
1. Un docente que nunca vio la plataforma crea un problema con 3 variables, unidades y 2 errores típicos en menos de 10 minutos.
2. 30 preguntas reales de cada facultad, elegidas por sus docentes, se reconstruyen aquí. Meta: 90% sin ayuda técnica.
3. Las 22 conversiones de `prototipo` y 200 más pasan igual en el servidor.
4. Un enunciado con `<script>` o un comando LaTeX prohibido se rechaza.
5. Todo se puede hacer solo con teclado.

## Fuentes
- MathLive: https://github.com/arnog/mathlive
- Tipos y opciones de WirisQuizzes: https://docs.wiris.com/quizzes/en/getting-started/wirisquizzes-question-types.html
- Versiones y licencias comprobadas en el registro de npm el 16/12/2026.
