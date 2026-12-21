# Demo · Centro de Preparación en Ciencias de la Salud

Ábrela con doble clic: `Demo_Centro_Salud.html`. Corre sin servidor y sin internet.

Demostración de venta para un **centro de capacitación** (`docs/22` §3.4) que prepara a estudiantes de una facultad de salud para el ciclo siguiente. El centro es ficticio y los datos son de ejemplo.

| Pantalla | Qué muestra |
|---|---|
| **Catálogo** | Los cursos con precio y horas, el paquete del ciclo completo y **el pago en cuotas**, con lo que pasa si una vence |
| **Elegir temas** | El estudiante arma su propia ruta por áreas. Es la autopráctica que pidió el cliente |
| **Mi ruta** | Camino y lista, con el estado de cada tema y lo que marcó para profundizar |
| **Mis cursos** | Un curso con horario: unidades, materiales, actividades, tarea con plazo, notas en escala vigesimal y el aviso de cuota por vencer |
| **Mis avances** | Dominio por tema y cuaderno de errores |
| **Autopráctica** | Se llega tocando un tema del camino: pregunta sin nota, pista al fallar, tutor que no da la respuesta, y explicación al cerrar |

## Por qué se ve así

Va en edición **`SCHOOL`**, no `HIGHER`. La tabla de `docs/24` §8 asigna `HIGHER` a «centro», pero esa columna es un punto de partida: **la edición se elige por quién estudia**, y aquí son estudiantes de pregrado. `SCHOOL` es «vivo, sin infantilizar»: Nunito, esquinas de 20 px, botón con peso, cuerpo de 17 px y acento turquesa.

Y como `SCHOOL` no apaga los premios, está encendido lo que `HIGHER` oculta: la racha, la meta de la semana y los logros. Eso existía en el kit desde la v21 (`docs/01` §4.12) y en la primera versión de esta demo no se veía.

Los colores de estado son los mismos de las otras ediciones, porque `docs/29` §3.1 no deja cambiarlos.

## Qué es de verdad y qué no

- **No hay servidor.** Nada se guarda al cerrar.
- El tutor responde con textos escritos a mano, con la forma que tendría: guía con preguntas y no entrega la respuesta antes de cerrar el ítem (`docs/01` §4.9).
- Los casos clínicos (`branched_clinical`, nivel N5) **no están**: hoy requieren plan Enterprise. Si este cliente los quiere, es una conversación de plan.
- Las preguntas de ejemplo son de anatomía y fisiología básica. Antes de mostrarla a un cliente de salud, **que las revise un docente del área**.
- Lleva el aviso que `docs/01` §4.9 exige en Medicina: material de estudio, no orientación clínica.

## Rehecha el 17/12/2026

La primera versión se veía plana. No era por el encargo de ser sobrio: era que `docs/29` no tenía con qué construir jerarquía ni profundidad. Se agregaron al sistema `--sup2`, una escala de sombra y el escalón de título de 49 px, y se corrigieron fallos de oficio en la demo:

- Se quitaron los rótulos sobre cada título, que no aportan nada.
- Los emoji que hacían de iconos se reemplazaron por **Lucide** (ISC), incrustada en el archivo: 28 iconos, un solo trazo.
- El catálogo dejó de ser una rejilla de tarjetas iguales y pasó a ser una lista con columnas, que es como un centro publica su oferta.
- Se quitó la tarjeta dentro de tarjeta en la práctica y se corrigió el salto de jerarquía de títulos.
- El aviso de cuota ya no lleva un borde grueso de color.
- Se tematizaron la selección de texto, el cursor, la barra de desplazamiento y el anillo de foco, y las cifras usan numeración tabular.

**Y se corrigió un error de `docs/29`:** la tabla afirmaba que los colores de estado cumplían 4.5 a 1 y no era cierto (`--ok` daba 3.9, `--warn` 3.8). Los tres se oscurecieron hasta que los doce pares pasan.

## Comprobado

En Chromium, el 17/12/2026: las cinco pantallas abren sin errores de consola; agregar un tema lo suma al camino; camino y lista muestran lo mismo; fallar da pista y acertar da explicación; el tutor no revela la respuesta con la pregunta abierta; el filtro por área funciona; el detector de oficio no deja hallazgos; a 360 px no hay desborde y la navegación se alcanza.

## Corregido el 21/12/2026

- *Matricularme* abre una ventana con el precio y, en el ciclo completo, la forma de pago. Al continuar queda **Pago pendiente**: el acceso lo abre el pago confirmado, no el botón.
- El catálogo lista los siete cursos. Los precios y horas de Microbiología (S/ 300, 36 h) y Salud Pública (S/ 240, 24 h) son **de ejemplo**: confírmalos antes de mostrarla.
- Cada tema tiene sus dos preguntas, su idea y sus pistas. Son 20 preguntas nuevas **sin revisar por un docente del área**.
- La opción fallada queda descartada en el segundo intento, y el segundo error también se marca.
