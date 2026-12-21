# Prototipo simple

Ábrelo con doble clic: `NexoSkill_Prototipo_Simple.html`. Corre sin servidor. Arriba a la derecha eliges el rol: alumno, docente o administrador.

Qué incluye y qué no: `ALCANCE.md`.

## Cómo está hecho
Es una capa sobre `../prototipo/fuente`, no una copia:

| Archivo | Para qué |
|---|---|
| `simple.js` | Menús cortos, tipos de actividad que se quedan, *Mi ruta* y panel sin ventas |
| `simple.css` | Aspecto del camino y botones que se ocultan |
| `build.py` | Une todo: `python build.py` |
| `prueba.js` | Recorre menús, cursos, elementos y tipos buscando errores |

Para cambiarlo, edita `simple.js` o `simple.css` y vuelve a ejecutar `build.py`. Si alguien cambia el prototipo grande en un punto que esta capa ajusta, `build.py` se detiene y lo dice.

## Qué es de verdad y qué no
- Tus respuestas, notas y cambios se guardan en el navegador, aparte de los del prototipo grande.
- Las demás personas y sus cifras son inventadas.
- El código del prototipo grande sigue dentro del archivo: lo que quedó fuera no se ve, pero no se eliminó. El producto real se programa aparte.
- La letra se carga de internet; sin conexión usa la del equipo.
