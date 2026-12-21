# NexoSkill · Kit de documentación v21.1

Documentación para programar NexoSkill **completo, en una sola entrega y sin fases**. Reemplaza a la v21.

**Novedad de la v21.1 (17/12/2026):** revisión completa del kit y cinco paquetes nuevos, P39 a P43. Empieza por `docs/28`.

NexoSkill es un **campus virtual completo, como Moodle, con actividades más interactivas**, y trae su propia web de ventas con blog y CRM. Es un producto independiente y **se construye desde cero** (decisión del 21/12/2026).

## Lee primero
**Antes que nada: `prototipo-simple/ALCANCE.md`.** El 21/12/2026 se aprobó una versión más simple y visual que la que describe este kit, para varias instituciones. El orden de trabajo está en `prototipo-simple/PLAN.md`.

0. **`docs/28`: hallazgos de la revisión y las decisiones del 17/12/2026. Manda sobre lo que contiene.**
0b. **`docs/30`: el inventario. Lo marcado «Por construir» dice qué paquete lo hace.**
1. `docs/08` §0 a §3: qué cambió, qué debes confirmar y un aviso sobre tu repositorio.
2. `docs/11`: qué significa construir desde cero, los módulos y el orden de montaje.
3. `docs/24`: los tres lugares, quién entra por dónde y la dirección de cada aula. **Manda sobre accesos y dominios.**
4. `docs/25`: autoaprendizaje, simulacros, clientes e ingreso de niños. **Manda en esos temas.**
5. `docs/26`: créditos de IA y cursos creados con IA. **Manda en esos temas.**
6. `docs/27`: compartir en el curso, preguntas básicas, *Mi ruta* y retos. **Manda en esos temas.**
7. `docs/23`: qué va dentro del curso, qué va fuera y los menús. **Manda sobre la navegación.**
8. `docs/22`: a quién le vende quién y qué ve cada tipo de institución.
9. El prototipo: abre `prototipo/NexoSkill_Prototipo_v21.html` con doble clic. La barra negra de arriba dice en qué dirección estarías y deja cambiar de lugar y de rol.

## Contenido
| Archivo | Para qué |
|---|---|
| `docs/01` | Qué hace el producto, planes, reglas y 54 criterios de aceptación |
| `docs/02` | Arquitectura y seguridad |
| `docs/03` | Reglas del motor y los 15 contratos originales |
| `docs/04` | API |
| `docs/05` | 54 paquetes de trabajo con dependencias y aceptación |
| `docs/06` | Un prompt por paquete, más el de revisión |
| `docs/07` | Datos personales, menores, WhatsApp, cobros |
| `docs/08` | Cambios, decisiones y lo que falta recibir |
| `docs/09` | Exámenes con los parámetros de Moodle, avisos y vigilancia |
| `docs/10` | Los 62 tipos, su categoría de consumo y los contratos nuevos |
| `docs/11` | Construcción desde cero: módulos, paquetes y orden |
| `docs/12` | Moodle 5.2 en adelante y plugin `qtype_nexo` |
| `docs/13` | Creación con IA: cuál usar, costo y cómo comprobarla |
| `docs/14` | Estilos por plan y modo infantil |
| `docs/15` | Editor de preguntas: construir como en Wiris |
| `docs/16` | Problemas de examen: circuitos, incisos y ecuaciones diferenciales |
| `docs/17` | Tareas con archivos y escalas: base 10, base 20 y letras |
| `docs/18` | Campus virtual: comparación con Moodle, condiciones, foros, **pesos de las notas**, roles y reportes |
| `docs/19` | Web de ventas de varias páginas en nexoskill.com, blog, CRM y prueba gratis |
| `docs/20` | Video interactivo: YouTube, Vimeo, Bunny o archivo, con preguntas |
| `docs/21` | Panel y administración: menú por rol, tarjetas, pendientes, buscador y módulos de gestión |
| `docs/22` | Plantillas: jardín, colegio, academia, centro de capacitación, universidad y empresa |
| **`docs/23`** | **El curso como centro: pestañas, dos bancos, certificados, menú corto y práctica por niveles** |
| **`docs/24`** | **Accesos, dominios y aulas independientes; mensualidades, jardín con cursos, material con IA y aspecto formal** |
| **`docs/25`** | **Autoaprendizaje por temas y rutas, simulacros, CRM de clientes, ingreso de niños y video de portada** |
| **`docs/26`** | **Créditos de IA: precios, saldo, compra, cobro de lo entregado, cursos y preguntas con IA** |
| **`docs/27`** | **Compartir textos, archivos y videos en toda aula; recursos y actividades nuevas; preguntas básicas a la vista; *Mi ruta*, retos y práctica en dos paneles** |
| `database/` | SQL completo desde una base vacía, guardia, pruebas y `ejecutar.sh` |
| `referencia/` | Código probado: contexto, evaluador matemático, circuitos, ecuaciones diferenciales, puntaje, escalas y nota final del curso |
| **`docs/28`** | **Hallazgos de la revisión, decisiones del 17/12/2026 y los paquetes P39 a P43** |
| **`docs/29`** | **Sistema de diseño: tokens, paleta, tipografía, componentes y las cuatro ediciones** |
| **`docs/30`** | **Inventario de plataforma: qué está especificado, qué se hereda, qué falta y qué está fuera** |
| `prototipo/` | El prototipo v21 y su código en `fuente/` |
| **`prototipo-simple/`** | **El prototipo simplificado, su alcance y su plan de trabajo** |
| `prototipo-v211/` | Prototipo de lo nuevo: sistema de diseño, camino visual, hotspot y reconversión |
| `demo-salud/` | Demo de venta: centro de capacitación para una facultad de salud (`docs/22` §3.4) |
| `fixtures/` | Archivos de ejemplo para el importador |

## Cómo empezar
1. Crea un repositorio nuevo, **privado** y vacío. Copia dentro este kit.
2. Ábrelo en tu editor.
3. De `docs/06`, pega el **bloque común** y debajo el prompt **P01**. Sigue con **P02**.
4. No avances hasta que las pruebas de P02 estén en verde. Después, reparte según `docs/05`.

## Montar la base de datos
```bash
createdb nexo                                   # una base vacía
ADMIN=postgres DB=nexo ./database/ejecutar.sh   # roles, tablas, guardia y pruebas
```

## Qué está probado y qué no
**Verificado el 21/12/2026, al quitar la dependencia de otro producto**
- Todo el SQL del kit, desde una base vacía en PostgreSQL 17: 222 tablas, la guardia en verde y 391 comprobaciones de aislamiento como `nexo_app`. Son las 363 anteriores y 28 nuevas sobre las tablas base.

**Verificado el 17/12/2026, en esta revisión**
- Las seis suites de `referencia/` se ejecutaron y pasan: `exam_scoring.py`, `math_evaluator.py` (p95 26 ms), `equation_checker.py`, `circuit_solver.py`, `CourseGrade.php` y `GradingScale.php`.

**Probado antes del 17/12/2026**
- La guardia rechaza una tabla sin protección y una clave foránea sin institución.
- `exam_scoring.py`, `math_evaluator.py` y `equation_checker.py`, con sus propios casos. `GradingScale.php`: 12 conversiones y 7 rechazos.
- `circuit_solver.py`: coincide con los **5 problemas resueltos por el profesor**, y con el motor del prototipo en los otros 4 problemas.
- Campus, en Chromium: un alumno completa un curso (video con pausas, actividad, foro, SCORM de ejemplo) y recibe su certificado; un docente arma otro, con cinco paquetes SCORM buenos y malos, condiciones, arrastre y copia; el administrador agrega personas por lista, cambia roles y anula un certificado.
- Web y ventas, en Chromium: formulario, prospecto, tablero, cliente, artículo, prueba gratis y las cinco demostraciones. 46 vistas a 360, 400, 760 y 1280 px, en claro y oscuro, sin desborde.
- Plantillas, en Chromium: ingreso con dibujos, agenda enviada a la familia, comunicado confirmado, matrícula, compra de plan y de skill con cupón, Yape por confirmar, cupo lleno, cambio único, asignación a un área, cambio de plantilla y datos separados entre instituciones.
- El curso como centro, en Chromium: crear un curso y, sin salir de él, cuestionario, tarea, pregunta propia, grupo, clase con asistencia y certificado; pasar una pregunta al banco general y traer otra; certificado emitido y visto en *Mis certificados*; skill de academia como curso; aula del jardín. 575 pantallas de siete instituciones y todos sus roles, a 360 y 1280 px, sin errores ni desborde.
- Accesos y aulas, en Chromium: una alumna rechazada en nexoskill.com; cliente y administrador cada uno a su lugar; cliente nuevo con su aula vacía en su dirección; dominio malo, pendiente y comprobado (simulado); soporte con motivo; aula suspendida; mensualidad vencida, acceso en pausa y pago; curso de jardín con cuento, juego y tarea, visto por el niño. 746 pantallas a 360 y 1280 px, y 240 de aulas recién creadas, sin errores, sin desborde y sin datos de otra institución.
- Autoaprendizaje, simulacros, clientes e ingreso infantil, en Chromium: crear un curso por temas y venderlo desde la portada; aprobar para abrir el siguiente; comprar un tema con Yape, confirmarlo y anularlo; prueba de nivel y ruta; simulacros creados, rendidos y con descuento en cinco tipos de institución; prospecto ganado, ficha, tareas, baja y recuperación; las cinco formas de ingreso de un niño; video de portada. 808 pantallas a 360 y 1280 px, y 251 de aulas recién creadas, sin errores ni desborde.
- Créditos de IA: 20 pedidos simultáneos con saldo para 7, en PostgreSQL: pasaron 7 y el saldo quedó en 0. En Chromium, **con una IA simulada**: curso de varios temas, cobro de lo entregado, fallos sin costo, reintento, revisión, límite por docente, compra con tarjeta y con Yape, vigencia al mes y al año, y preguntas desde cuestionario y simulacro.
- Compartir, preguntas y *Mi ruta*, en Chromium: los 26 tipos del editor creados, probados y editados desde la galería; preguntas agregadas sin salir del cuestionario; arrastre para ordenar, emparejar y completar; publicación de texto, video, PDF, audio y archivo de video en un paso; muro, elección, glosario, libro y foro con archivos; *Mi ruta*, retos con tiempo y segunda oportunidad. 814 pantallas a 360 y 1280 px, y 253 de aulas recién creadas, sin errores ni desborde. En PostgreSQL, 20 votos simultáneos con cupo 7: entraron 7.
- Panel y gestión, en Chromium: las opciones de menú de los cuatro roles abren sin errores y ningún botón queda sin acción; venta con cupón y cuotas, anulación con nota de crédito, aviso de pago del alumno y confirmación, consulta de ida y vuelta, cruce de horarios, módulos encendidos y apagados, y que la suma del gráfico sea igual a la lista.
- Nota final: `CourseGrade.php` con 13 casos, e igual al prototipo en 4,000 cursos al azar, con las dos reglas del sustitutorio.
- Video interactivo, en Chromium: 13 enlaces buenos y malos; un archivo de video real, con siete pausas de seis tipos, marcas arrastradas, regreso al fallar y salto por decisión. YouTube, Vimeo y Bunny se probaron **con reproductores simulados** que imitan su protocolo.
- Prototipo, en Chromium: editor visual (22 conversiones de fórmula, insertar, editar, publicar, responder en práctica y en examen, a 360 px); los 57 tipos; exámenes de 31 temas en 5 niveles y 4 comportamientos; 60 versiones de cada uno de los 21 problemas de examen; un circuito dibujado desde cero; Tareas de principio a fin en base 10, base 20 y letras; los 50 juegos infantiles de 3 a 8 años; pantallas de 360 a 1280 px.

**No probado**
- **Todo lo de la v21.1 (P39 a P43) está diseñado, no programado.** El prototipo `prototipo-v211/` lo muestra funcionando, pero no hay servidor detrás: los datos son de ejemplo y nada se guarda al cerrar.
- **Los tipos 58 a 62** (serie numérica, analogía, serie de figuras, matriz lógica, atención) no están en el prototipo v21: la línea de «los 57 tipos» de arriba se refiere a los anteriores.
- **La biblioteca de medios no existe:** el prototipo usa un diagrama dibujado a mano para la demostración.
- **Los paquetes P48 a P54** (cursos, tareas, ventas, comprobantes, certificados, CRM y reportes) tienen alcance y criterios, pero sus tablas propias todavía no están diseñadas.
- `TenantContext.php` cambió el 21/12/2026 y solo se probó con una conexión simulada, no dentro de Laravel.
- **Videos reales de YouTube, Vimeo y Bunny**: desde aquí no hay acceso a esos sitios. Es lo primero de P31.
- Un Moodle real. La entrada y las notas del prototipo son simuladas.
- **El plugin `qtype_nexo` está diseñado, no programado.**
- Culqi, SUNAT, WhatsApp y Aptio SCORM: no conectados. En el panel del prototipo, correos, integraciones, respaldos y estado de los servicios son simulados.
- El costo real de un crédito: es una estimación (`docs/26` §1).
- «Crear con IA» con un modelo real: se probó con respuestas simuladas, buenas y malas.
- Dominios, certificados, pases y cobro automático: diseñados y simulados; las reglas de la base sí están probadas.
- La cámara que lee la tarjeta, las tablets del aula y el enlace de casa: diseñados y simulados; sus reglas en la base sí están probadas.
- Arrastrar con el dedo en un celular real, y el micrófono: se probó el arrastre con mouse y solo el formulario de la grabación.
- Carga: ninguna cifra de capacidad está medida.
- PostgreSQL 17, PHP 8.4, Safari, Firefox y celulares físicos.
- El contenido de ingeniería, salud e infantil **no lo revisó un especialista**.

## Sobre el prototipo
- Los alumnos de «Vigilar» y «Resultados», las cifras de la institución y los nombres son inventados.
- El editor usa MathLive de verdad. El campo del enunciado imita a TipTap: solo texto y fórmulas.
- «Crear con IA» funciona al abrirlo dentro de un visor con IA. En el archivo local muestra un ejemplo.
- Los problemas de examen son una demo. Lee `docs/16` §7 antes de venderlos.
- En Tareas, los archivos se abren solo durante la visita: el prototipo guarda las fotos reducidas, no los PDF.
- **Campus:** tu avance, tus notas y tus foros son reales dentro del prototipo; las demás personas y sus notas son de ejemplo. Lee el manifiesto de cualquier SCORM, pero solo reproduce el de ejemplo.
- **Video:** dentro de un visor con IA no se cargan videos de otros sitios; usa un reloj de prueba para colocar las preguntas. Un video de tu equipo sí se reproduce, pero no se guarda al cerrar. Para ver YouTube, Vimeo o Bunny, sube el archivo del prototipo a un servidor `https`.
- **Web:** los paneles de la portada son de muestra. El formulario guarda en el navegador, no envía nada. Los textos legales son marcadores.
- Para modificarlo: edita `prototipo/fuente/` y ejecuta `python3 build.py`; genera `index.html`.
- Corre sin servidor, así que contiene las respuestas. El producto real nunca debe hacerlo.
- No incluye: Misión de Hoy, duelos, ligas, foto del cuaderno ni pagos reales. Se construyen con `docs/01`.
