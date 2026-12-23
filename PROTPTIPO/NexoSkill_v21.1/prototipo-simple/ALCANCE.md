# NexoSkill · Alcance de la versión simple

**La idea:** una plataforma para aprender de forma visual. Cursos detallados, muchas maneras de practicar y un camino que muestra el avance. Primero se construyó la parte de aprender y enseñar; ahora se suma el resto del prototipo completo.

Aprobado el 21/12/2026. **Manda sobre el resto del kit** en qué se construye. El kit queda como referencia de cómo hacerlo.

## Quién entra

| Rol | Menú |
|---|---|
| **Alumno** | Inicio · Mis cursos · Mi ruta · Practicar · Retos e insignias · Simulacros · Mis notas · Calendario · Mis certificados · Comprar cursos |
| **Docente** | Inicio · Mis cursos · Por calificar · Banco de preguntas · Tipos de actividad · Retos e insignias · Simulacros · Mis alumnos · Mensajes · Calendario |
| **Administrador** | Inicio · Cursos · Banco de preguntas · Retos e insignias · Simulacros · Alumnos · Docentes · Secciones · Avance y riesgo · Apariencia |
| **Familia** | Inicio · Notas y avances · Asistencia · Horario · Tareas · Mensajes · Anuncios |

La **familia** solo mira, y solo a los alumnos que el administrador le confirmó. Lo que sí hace: confirma los anuncios que lo piden, justifica faltas y habla con los docentes y con la institución. En kinder ve la agenda del día y los avances por área.

## Cursos, con detalle
- **Contenido por secciones:** texto, archivo, video con preguntas, audio, enlace, página, carpeta, libro y láminas.
- **Participar:** foro, muro, elección, encuesta, glosario y clase en vivo por enlace.
- **Practicar y evaluar:** actividad interactiva, práctica por niveles, cuestionario, tarea y certificado.
- **Dentro de cada curso:** contenido, evaluaciones, calificaciones con pesos, participantes, banco propio, asistencia, certificado, informes y ajustes.

## 58 tipos de actividad

| Grupo | Tipos |
|---|---|
| **Para cualquier curso** | Opción múltiple · verdadero o falso · varias respuestas · relacionar · ordenar · completar espacios · respuesta abierta · numérica · corta |
| **Lectura e idiomas** | Lectura con preguntas · escuchar y elegir · dictado · conversación · hablar |
| **Juegos** | Clasificar · marcar palabras · crucigrama · sopa de letras · memoria · tarjetas · contrarreloj |
| **Explorar y decidir** | Decisiones con consecuencias · escena con pausas · encuentra en la imagen · antes y después · línea del tiempo · armar el gráfico · tocar el dibujo · caso clínico · escalera segura · lámina interactiva |
| **Matemática y ciencias** | Fórmula · paso a paso · balanza · pintar partes · mover una curva · número con unidad · problema por etapas · relacionar con gráficos · desarrollo paso a paso · circuito con incisos · armar la caja · recta tangente |
| **Cálculo e ingeniería** | Integral con constante · fórmula con varias letras · valor y unidad separados · opciones con errores típicos · verdadero o falso con caso · matriz · raíces y números complejos · intervalo · dibujar el diagrama · superficie en 3D · escribir y graficar f(t) · función que cumple una ecuación |
| **Salud** | Tocar los latidos · escuchar el corazón · medir en el trazo |

Todos tienen su formulario, su ejemplo para probar y su corrección en el servidor.

## Tres niveles
Cada institución elige el suyo en *Apariencia*, y un curso puede usar otro: un colegio con inicial y secundaria usa dos.

| Nivel | Cómo se ve |
|---|---|
| **Kinder** | Letras y botones grandes, colores alegres |
| **Colegio** | Colorido y ordenado |
| **Instituto o universidad** | Sobrio, con más contenido a la vista |

El alumno que solo tiene cursos de kinder ve **otra pantalla, sin menú**: sus mundos, los juegos de cada uno y sus estrellas, todo con voz. Entra tocando su dibujo en un equipo que su docente autorizó. Un curso de kinder lleva solo textos, páginas, libros, láminas, audios y actividades.

El **editor visual** arma láminas interactivas con plantillas, fondos, dibujos propios, textos y fotos. Cada cosa adorna, es correcta, no lo es, se arrastra o recibe. Con el mismo editor se hacen la **portada** de un curso y las **láminas** de contenido, que solo se miran. Es un editor simple, no un programa de diseño.

## Lo que se suma del prototipo completo
El 22/12/2026 se pidió que la plataforma tenga **las mismas funciones que el prototipo completo** (`../prototipo/`). Lo que antes quedaba fuera entra ahora, por bloques y en este orden:

1. **Aprender y evaluar:** insignias, puntos, retos, historial de práctica, simulacros, importar preguntas y los 17 tipos que faltan.
2. **Familias y gestión:** portal de familias, comunicados, mensajes, horarios, sedes, roles y permisos, soporte, reclamaciones, auditoría y plantillas por tipo de institución.
3. **Ventas y pagos:** catálogo, paquetes, cuotas, cupones, comprobantes, prospectos, web de ventas y blog.
4. **IA y conexiones:** crear con IA, créditos, SCORM y Moodle.

Mientras un bloque no esté hecho, sus opciones no aparecen en los menús.

## Decidido
- **Varias instituciones** (21/12/2026). Cada una con sus alumnos, cursos, colores y dirección, separados de las demás. NexoSkill las crea y suspende desde una pantalla mínima propia.
- **Tres niveles y editor visual** (22/12/2026). Kinder deja de estar fuera. Su contenido lo revisa una docente de inicial antes de publicarse.
- **Mismas funciones que el prototipo completo** (22/12/2026). Reemplaza la decisión de dejar fuera lo comercial y administrativo.
- **Pago en línea con Culqi** (23/12/2026). Cada institución cobra con su propia cuenta.

El orden de trabajo está en [PLAN.md](PLAN.md).

## Por decidir
1. **¿Qué emisor de comprobantes?** Hace falta saberlo antes de S32.
2. **¿Qué materias van primero?** Definen qué contenido de ejemplo y qué tipos se pulen antes.
