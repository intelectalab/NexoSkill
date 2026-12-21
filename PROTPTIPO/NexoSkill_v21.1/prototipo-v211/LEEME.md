# Prototipo v21.1

Ábrelo con doble clic: `NexoSkill_Prototipo_v211.html`. Corre sin servidor y sin internet.

**Muestra solo lo que la v21 no tenía.** Las 814 pantallas que ya existen están en `prototipo/`.

| Pantalla | Paquete | Qué demuestra |
|---|---|---|
| 1 · Sistema de diseño | P39 | Los tokens de `docs/29`. Cambia la edición arriba: todo sale de los mismos componentes |
| 2 · Mi ruta, camino visual | P42 | El camino con un nodo por tema, junto a la lista actual. Mismos datos |
| 3 · Práctica en dos paneles | — | La pantalla que ya existía, con el sistema de diseño puesto |
| 4 · Tocar el dibujo, alumno | P41 | El tipo `hotspot` resolviéndose sobre un diagrama |
| 5 · Tocar el dibujo, docente | P41 | **El formulario que hoy no existe.** Elige una parte y toca el dibujo |
| 6 · Reconversión de banco | P40 | Importar, que la IA proponga tipos interactivos y aprobar por lote |

## Qué es de verdad y qué no

- **No hay servidor.** Los datos son de ejemplo y nada se guarda al cerrar.
- En la pantalla 4, el prototipo **tiene** las coordenadas correctas porque corre sin servidor. En el producto viven en `question_version_secrets` y no salen en ninguna respuesta de alumno antes de cerrar el ítem.
- La IA no se invoca: la pantalla 6 muestra propuestas escritas a mano, con la forma que tendrían.
- El corazón es un **esquema dibujado para esta demostración**, no una imagen de la biblioteca de medios, que todavía no existe.
- Las tipografías son las del sistema operativo. En el producto se sirven desde el propio dominio.

## Comprobado

En Chromium, el 17/12/2026: las seis pantallas abren sin errores de consola; acertar y fallar un hotspot; colocar las seis partes y habilitar *Publicar*; aprobar un lote de reconversión; la segunda oportunidad de la práctica; las cuatro ediciones cambian solo con tokens; a 360 px no hay desborde horizontal.

## Corregido el 21/12/2026

- **Tocar el dibujo:** cuenta los aciertos, da una segunda oportunidad con pista y se resuelve con teclado (flechas y Enter). La mira no delata dónde están las partes. La tolerancia se mide en píxeles del dibujo, como pide `docs/03`.
- **Práctica:** son cinco ejercicios y *Continuar* pasa al siguiente. La opción fallada queda descartada y el segundo error se marca.
- **Reconversión:** las cifras cuadran. De 120 preguntas, 45 cambian de tipo (45 créditos), 72 se dejan igual y 3 no se convierten.
- La franja de resultado respeta el margen de la tarjeta.
