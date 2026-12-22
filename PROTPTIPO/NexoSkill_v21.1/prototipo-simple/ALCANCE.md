# NexoSkill · Alcance de la versión simple

**La idea:** una plataforma para aprender de forma visual. Cursos detallados, muchas maneras de practicar y un camino que muestra el avance. Más simple que un sistema de gestión: no vende, no factura y no lleva la administración de una institución.

Aprobado el 21/12/2026. **Manda sobre el resto del kit** en qué se construye. El kit queda como referencia de cómo hacerlo.

## Quién entra

| Rol | Menú |
|---|---|
| **Alumno** | Inicio · Mis cursos · Mi ruta · Practicar · Mis notas · Calendario · Mis certificados |
| **Docente** | Inicio · Mis cursos · Por calificar · Banco de preguntas · Tipos de actividad · Mis alumnos · Calendario |
| **Administrador** | Inicio · Cursos · Banco de preguntas · Alumnos · Docentes · Secciones · Avance y riesgo · Apariencia |

## Cursos, con detalle
- **Contenido por secciones:** texto, archivo, video con preguntas, audio, enlace, página, carpeta, libro y láminas.
- **Participar:** foro, muro, elección, encuesta, glosario y clase en vivo por enlace.
- **Practicar y evaluar:** actividad interactiva, práctica por niveles, cuestionario, tarea y certificado.
- **Dentro de cada curso:** contenido, evaluaciones, calificaciones con pesos, participantes, banco propio, asistencia, certificado, informes y ajustes.

## 41 tipos de actividad

| Grupo | Tipos |
|---|---|
| **Para cualquier curso** | Opción múltiple · verdadero o falso · varias respuestas · relacionar · ordenar · completar espacios · respuesta abierta · numérica · corta |
| **Lectura e idiomas** | Lectura con preguntas · escuchar y elegir · dictado · conversación · hablar |
| **Juegos** | Clasificar · marcar palabras · crucigrama · sopa de letras · memoria · tarjetas · contrarreloj |
| **Explorar y decidir** | Decisiones con consecuencias · escena con pausas · encuentra en la imagen · antes y después · línea del tiempo · armar el gráfico · tocar el dibujo · caso clínico · escalera segura · lámina interactiva |
| **Matemática y ciencias** | Fórmula · paso a paso · balanza · pintar partes · mover una curva · número con unidad · problema por etapas · relacionar con gráficos · desarrollo paso a paso · circuito con incisos |

El docente ya tiene formulario para una parte. En el producto, todo tipo que se ofrezca debe tener el suyo.

## Tres niveles
Cada institución elige el suyo en *Apariencia*, y un curso puede usar otro: un colegio con inicial y secundaria usa dos.

| Nivel | Cómo se ve |
|---|---|
| **Kinder** | Letras y botones grandes, colores alegres |
| **Colegio** | Colorido y ordenado |
| **Instituto o universidad** | Sobrio, con más contenido a la vista |

El alumno que solo tiene cursos de kinder ve **otra pantalla, sin menú**: sus mundos, los juegos de cada uno y sus estrellas, todo con voz. Entra tocando su dibujo en un equipo que su docente autorizó. Un curso de kinder lleva solo textos, páginas, libros, láminas, audios y actividades.

El **editor visual** arma láminas interactivas con plantillas, fondos, dibujos propios, textos y fotos. Cada cosa adorna, es correcta, no lo es, se arrastra o recibe. Con el mismo editor se hacen la **portada** de un curso y las **láminas** de contenido, que solo se miran. Es un editor simple, no un programa de diseño.

## Qué queda fuera
- Web de ventas, blog, CRM, cobros, cuotas, cupones y comprobantes.
- Soporte, reclamos, sedes, horarios, auditoría e integraciones en pantalla.
- Portal de familias y plantillas por tipo de institución.
- Creación con IA y créditos.
- SCORM y conexión con Moodle.
- 17 tipos de una sola especialidad, como leer un electrocardiograma o dibujar superficies en 3D.

Nada de esto se borra: sigue en `../prototipo/` y en `../docs/`.

## Decidido
- **Varias instituciones** (21/12/2026). Cada una con sus alumnos, cursos, colores y dirección, separados de las demás. NexoSkill las crea y suspende desde una pantalla mínima propia.
- **Tres niveles y editor visual** (22/12/2026). Kinder deja de estar fuera. Su contenido lo revisa una docente de inicial antes de publicarse.

El orden de trabajo está en [PLAN.md](PLAN.md).

## Por decidir
1. **¿Se cobra dentro de la plataforma?** Aquí se asume que no.
2. **¿Qué materias van primero?** Definen qué contenido de ejemplo y qué tipos se pulen antes.
