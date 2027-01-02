import type { ItemType } from '../courses/api';
import type { Role } from './api';
import type { HowTo } from './guides';

/**
 * Cómo se usa cada actividad o recurso de un curso. La de una pantalla se busca por su dirección, en guides.ts;
 * esto vive dentro de un curso, así que se busca por su tipo. «Ten en cuenta» dice si pone nota y con qué se confunde.
 */
const items: Partial<Record<ItemType, HowTo>> = {
  LABEL: {
    steps: [
      'Escribe una frase o dos: una bienvenida, una indicación o un aviso.',
      'Elige en qué módulo va.',
      'Guárdalo: se lee en la misma lista del curso, sin abrir nada.',
    ],
    example: '«Antes de la tarea, repasa el video de arriba».',
    notes: [
      'No pone nota ni cuenta para el avance: es un cartel, no una actividad.',
      '¿Es una lectura larga? Usa «Página», que tiene su propia pantalla.',
    ],
  },
  DOCUMENT: {
    steps: [
      'Sube tu archivo: PDF, Word, Excel, presentación o imagen.',
      'Ponle un nombre que diga qué es, no «documento1».',
      'Decide si se puede descargar. Un PDF o una imagen se ve dentro del curso, casi a pantalla completa.',
    ],
    example: 'Una infografía que ya hiciste en otro programa: la subes tal cual y todos la ven.',
    notes: [
      'No pone nota.',
      '¿Lo vas a corregir seguido, o a repetir cambiando una palabra? Usa «Láminas». ¿Son más de tres o cuatro archivos? Usa «Carpeta».',
    ],
  },
  VIDEO: {
    steps: [
      'Pega la dirección del video, de YouTube, Vimeo o Bunny. Uno corto también se puede subir.',
      'Si quieres, pon preguntas de tu banco en el minuto que elijas: ahí el video se detiene.',
      'Elige cuánto hay que ver para darlo por hecho.',
    ],
    example: 'La clase grabada, con tres preguntas repartidas para que nadie la deje a la mitad.',
    notes: [
      'No pone nota en el libro, aunque tenga preguntas.',
      'Sin preguntas, es solo un video. ¿Es solo sonido? Usa «Audio».',
    ],
  },
  AUDIO: {
    steps: [
      'Sube un audio o grábalo aquí mismo.',
      'Si puedes, escribe lo que se dice: ayuda a quien no puede oírlo.',
      'Guárdalo: el alumno lo escucha las veces que quiera.',
    ],
    example: 'Cómo se pronuncian las veinte palabras de la semana.',
    notes: ['No pone nota.', 'Acepta MP3, M4A, OGG, WAV y WebM.'],
  },
  LINK: {
    steps: [
      'Pega la dirección de la página, completa.',
      'Elige si se ve dentro del curso o en otra pestaña.',
      'Escribe qué van a encontrar ahí.',
    ],
    example:
      'La norma técnica publicada en la web del ministerio, con la nota «lean solo el capítulo 2».',
    notes: [
      'No pone nota ni sabe qué hizo el alumno ahí. Si necesitas eso, usa «Herramienta externa».',
      'Si esa página cambia o se cae, el enlace deja de servir y nadie te avisa: pruébalo de vez en cuando.',
    ],
  },
  TEXT: {
    steps: [
      'Escribe la lectura, o parte de una plantilla: lección, guía de laboratorio o bienvenida.',
      'Ordénala con títulos y listas, y agrega imágenes, enlaces o fórmulas. También puedes pegar desde Word.',
      'Mírala con «Ver como alumno»: se lee de corrido y se ve bien en el celular.',
    ],
    example: 'La guía de la primera semana, con lo que hay que leer y las fechas.',
    notes: [
      'No pone nota.',
      'Es una sola lectura. Si son muchas partes, usa «Libro», que tiene índice.',
    ],
  },
  FOLDER: {
    steps: [
      'Suelta aquí todos los archivos que van juntos.',
      'Ordénalos y di en una línea qué hay adentro.',
      'Guárdala: el alumno los baja de uno en uno o todos en un .zip.',
    ],
    example: 'Las diez cotizaciones de muestra del caso práctico.',
    notes: ['No pone nota.', 'Para uno o dos archivos basta con «Archivo».'],
  },
  BOOK: {
    steps: [
      'Agrega los capítulos, o trae un Word y se separa solo por sus títulos.',
      'Escribe cada capítulo como una página.',
      'Ordénalos: con ellos se arma el índice.',
    ],
    example: 'El manual del curso, con un capítulo por tema.',
    notes: [
      'No pone nota.',
      'A diferencia de «Página», el alumno puede ir directo a un capítulo y volver.',
    ],
  },
  SLIDES: {
    steps: [
      'Parte de una plantilla y cambia las palabras, las fotos o las formas. Todo se arrastra.',
      'Duplica la lámina para hacer la siguiente.',
      'Guárdalas: el alumno las pasa una por una.',
    ],
    example:
      'Con «Foto para rotular», pones la foto de una bomba de agua y escribes encima el nombre de cada parte. Si te equivocas en uno, lo corriges aquí.',
    notes: [
      'No pone nota y el alumno no responde nada: solo mira. Si quieres que haga algo, usa «Lámina interactiva», al crear una pregunta.',
      '¿Tu material ya está diseñado? Súbelo como «Archivo». ¿Son muchas páginas de lectura? Usa «Libro».',
    ],
  },
  FORUM: {
    steps: [
      'Escribe la pregunta o el caso.',
      'Elige cómo conversan: una sola conversación, un tema por persona o preguntas y respuestas.',
      'Decide si hay que participar antes de leer a los demás.',
    ],
    example: 'Dudas de la unidad, donde los propios compañeros se ayudan.',
    notes: [
      'Solo pone nota si tú marcas «Lleva nota».',
      'En el foro se conversa; en el «Muro» se muestra.',
    ],
  },
  WALL: {
    steps: [
      'Escribe la consigna. Si lo necesitas, agrega columnas: temas, o los pasos de un proyecto.',
      'Decide si revisas cada publicación antes de que la vean, y quién puede pasarla a otra columna: solo tú o también quien la escribió.',
      'Cada quien publica un texto, una foto o un archivo, uno al lado del otro.',
    ],
    example:
      '«Tablero del proyecto»: cada idea empieza en «Ideas» y la pasan a «En marcha» y a «Listo».',
    notes: [
      'No pone nota: para calificar un trabajo está la «Tarea».',
      'Aquí se muestra; para conversar está el «Foro».',
      'Si las revisas tú, nadie más ve una publicación hasta que la apruebas.',
    ],
  },
  CHOICE: {
    steps: [
      'Escribe la pregunta y sus opciones.',
      'Si repartes grupos u horarios, pon cuántos entran en cada opción.',
      'Decide cuándo se ve el resultado y si pueden cambiar su voto.',
    ],
    example: 'Elegir el tema del trabajo final entre cuatro, con cinco cupos cada uno.',
    notes: [
      'No pone nota. Es un voto por persona.',
      'Es una sola pregunta. Si son varias, usa «Encuesta».',
    ],
  },
  SURVEY: {
    steps: [
      'Parte de una plantilla o escribe tus preguntas.',
      'Decide si es anónima y hasta cuándo se responde.',
      'Mira las respuestas en «Resultados».',
    ],
    example: 'Qué les costó más de la unidad y a qué ritmo quieren seguir.',
    notes: [
      'No pone nota: nada está bien ni mal.',
      'Anónima se responde con más sinceridad, pero nadie sabrá quién dijo qué. Sus resultados aparecen de 5 en 5 respuestas.',
    ],
  },
  GLOSSARY: {
    steps: [
      'Agrega las primeras palabras con su significado, o sube una lista en Excel.',
      'Decide si los alumnos también pueden agregar.',
      'Elige si revisas lo que agregan antes de que lo vean los demás.',
    ],
    example: 'El vocabulario técnico que aparece en las normas.',
    notes: [
      'No pone nota.',
      'A diferencia de una «Página», aquí se busca por palabra y crece con el curso.',
    ],
  },
  LIVE: {
    steps: [
      'Pon el día, la hora y cuánto dura, y pega el enlace de Zoom, Meet o Teams.',
      'Si se repite, crea todas las clases de una vez.',
      'Después puedes poner el enlace de la grabación.',
    ],
    example: 'La asesoría de los miércoles antes del examen.',
    notes: [
      'No pone nota. Queda en el calendario de cada alumno.',
      'La reunión la creas tú en Zoom, Meet o Teams: aquí se guarda el enlace, y no se graba sola.',
      'No es la «Partida en vivo», que es un juego de preguntas.',
    ],
  },
  GAME: {
    steps: [
      'Ponla en su módulo y elige cómo se juega. «En clase»: tú la abres ese día, muestras el código y todos responden a la vez. «Programada»: cada alumno la juega solo, entre la fecha en que se abre y la de cierre.',
      'Las preguntas salen de tus cuestionarios, de tu banco, o las escribes ahí mismo: marcas el círculo de la correcta y listo. En clase se eligen al abrirla; en la programada, al crearla.',
      'Queda hecha al responder, y a quien faltó se la marcas tú.',
    ],
    example: 'Una partida al final del módulo 2: quien participó ya puede pasar al módulo 3.',
    notes: [
      'No pone nota: suma más quien acierta más rápido, y es para repasar. Para evaluar, usa «Cuestionario».',
      'La programada se juega una sola vez.',
    ],
  },
  ACTIVITY: {
    steps: [
      'Elige las preguntas de tu banco, una por una, o crea una nueva.',
      'Ordénalas y elige cómo se ven.',
      'Guárdala: cada alumno las responde a su ritmo y ve al momento si acertó.',
    ],
    example: 'Seis preguntas al terminar la clase de fracciones, sin presión.',
    notes: [
      'No pone nota: es para practicar. Si tiene que contar, usa «Cuestionario».',
      'Aquí caben los juegos, como la ruleta de palabras y el rompecabezas.',
    ],
  },
  PRACTICE: {
    steps: [
      'Elige una categoría del banco.',
      'Elige el nivel para empezar.',
      'El alumno responde las que quiera y va subiendo de nivel.',
    ],
    example: 'La categoría del examen de admisión, para que practiquen en vacaciones.',
    notes: [
      'No pone nota: cada alumno va a su ritmo.',
      '¿Quieres que todos respondan las mismas preguntas? Usa «Actividad interactiva».',
    ],
  },
  QUIZ: {
    steps: [
      'Elige las preguntas del banco y cuánto vale cada una.',
      'Pon el tiempo, los intentos y cuándo se ven las respuestas.',
      'Dale su peso: su nota va al libro del curso.',
    ],
    example: 'El examen de la unidad: treinta minutos y un solo intento.',
    notes: [
      'Pone nota y se corrige solo. Las respuestas abiertas las calificas tú.',
      'Los juegos no entran si se corrige al entregar, porque dicen al momento si acertó. Para repasar sin nota, usa «Actividad interactiva» o una «Partida en vivo».',
    ],
  },
  TASK: {
    steps: [
      'Escribe qué hay que entregar, y si es un texto, un archivo o los dos.',
      'Pon hasta cuándo se entrega y, si quieres, con qué puntos vas a calificar.',
      'Lees cada trabajo y le pones nota y retroalimentación.',
    ],
    example: 'El informe de laboratorio en PDF, antes del viernes.',
    notes: [
      'Pone nota, y va al libro del curso.',
      'Si solo quieres que todos vean lo de todos, usa el «Muro».',
    ],
  },
  SCORM: {
    steps: [
      'Sube el .zip que te dio el programa donde se hizo, como Storyline o iSpring.',
      'Pruébalo como lo verá el alumno.',
      'Elige qué puntaje cuenta, o ninguno.',
    ],
    example: 'El módulo de seguridad que ya tenía la empresa.',
    notes: [
      'La nota la pone el paquete. Si no la manda, o eliges «Ninguna», no hay nota.',
      'Se completa cuando el paquete dice que terminó. ¿Es un examen? Mejor un «Cuestionario».',
    ],
  },
  EXTERNAL: {
    steps: [
      'Elige la herramienta de la lista. Si no está, la registra primero quien administra la institución.',
      'Si te dieron el enlace de una práctica en especial, pégalo.',
      'Elige si su nota cuenta, y ábrela una vez para comprobar que funciona.',
    ],
    example: 'El simulador de circuitos del proveedor, con su puntaje.',
    notes: [
      'La nota la manda la herramienta. Si no la manda, o eliges «Sin nota», no hay nota.',
      'El alumno pasa sin otra clave. Si solo quieres abrir una página, basta con «Enlace».',
    ],
  },
  CERTIFICATE: {
    steps: [
      'Ponlo al final del curso: el alumno ve aquí cuánto le falta.',
      'Qué hay que cumplir y cómo se ve se elige en la pestaña «Certificado» del curso.',
      'Al cumplirlo, aquí mismo aparece su certificado.',
    ],
    example: '«Te falta aprobar el examen final», y al aprobarlo, el botón para descargarlo.',
    notes: [
      'No pone nota.',
      'Un curso puede dar certificados distintos a grupos distintos: se arma en esa misma pestaña.',
    ],
  },
};

/** Las herramientas del curso que no son una actividad ni una entrada del menú. */
export const toolGuides = {
  /** La que se abre desde la cabecera del curso, sin ponerla en un módulo. */
  liveGame: {
    steps: [
      'Sirve para repasar en clase: todo el curso responde la misma pregunta a la vez. Marca de dónde salen las preguntas, o escríbelas ahí mismo, y pon el tiempo de cada una.',
      'Muestra el código en la pantalla. Cada alumno entra a «Mis cursos», toca «Partida en vivo» y lo escribe.',
      'Pasa las preguntas a tu ritmo. Suma más quien acierta más rápido, y al final sale el podio.',
    ],
    example: 'Diez minutos al final de la clase, con cinco preguntas de lo que acabas de explicar.',
    notes: [
      'No pone nota: para evaluar, usa un «Cuestionario».',
      '¿Quieres que cuente para abrir el siguiente módulo, o que cada uno la juegue cuando pueda? Agrégala como actividad en «Contenido».',
    ],
  },
  attendance: {
    what: 'Sirve para que los alumnos marquen solos, a la hora de la clase, y tú solo revises. También puedes seguir con «Pasar lista», como siempre.',
    steps: [
      'Toca «Programar una sesión», elige el día y cómo se marca: con un código en el salón, con un botón, con el carné o sola en la clase en vivo.',
      'Las horas ya vienen puestas. Si quieres otras, o repetirla cada semana, están en «Más opciones». Toca «Guardar cambios».',
      'A la hora de la clase, toca «Mostrar el código». Cuando cierra, quien no marcó queda con falta, y tú puedes cambiarlo.',
    ],
    example:
      'Tu clase es a las 7:00 p. m. Se puede marcar desde las 6:45, desde las 7:10 cuenta como tarde y a las 8:30 se cierra. Lo repites cuatro semanas y ya está listo todo el mes.',
    notes: [
      'Si nadie marcó, no se pone ninguna falta: puede que no hubiera clase.',
      'El código cambia cada 30 segundos, así que una foto de hace un rato ya no sirve.',
      'Lo que tú corriges siempre manda sobre lo que marcó el alumno.',
    ],
  },
  attendanceTable: {
    what: 'Es el registro de asistencia del curso: cada alumno en una fila y cada sesión en una columna.',
    steps: [
      'Mira el porcentaje junto al nombre: de las clases que le tocaban, a cuántas vino.',
      'Desliza de lado para ver cada día. La falta va encerrada, para encontrarla de un vistazo.',
      'Abajo está el porcentaje de cada día y el de todo el curso. Con el botón de arriba lo bajas a Excel.',
    ],
    example: 'De 10 clases, Luis vino a 7, llegó tarde a 1 y faltó a 2: asiste al 80 %.',
    notes: [
      'Una falta justificada no cuenta, ni a favor ni en contra.',
      '¿Hay un error? Abre esa lista en «Listas pasadas» y corrígela: el porcentaje cambia solo.',
    ],
  },
  attendanceGrade: {
    what: 'Sirve para que venir a clase valga una nota más. Está apagado: si no lo enciendes, la asistencia no cambia ninguna nota.',
    steps: [
      'Marca «La asistencia también cuenta para la nota» y pon cuánto pesa, como en un examen.',
      'Cambia cuánto vale cada marca si lo necesitas: asistió 100, tarde 50 y faltó 0 ya vienen puestos.',
      'Toca «Ver a cuántos alumnos les cambia» y guarda. Sale como una columna más en el libro de notas.',
    ],
    example:
      'De 4 clases, Ana vino a 2, llegó tarde a 1 y faltó a 1: (100 + 100 + 50 + 0) ÷ 4 = 62.5 %, que es un 12.5 de 20.',
    notes: [
      'Una falta justificada sale de la cuenta: no baja la nota.',
      'Solo cuentan las clases que ya pasaron. Quien todavía no tiene ninguna no recibe un cero.',
      'Esta nota no se cambia a mano: corrige la lista de ese día y cambia sola. Un sustitutorio no la reemplaza.',
    ],
  },
  weights: {
    steps: [
      'Pon un peso a cada evaluación: al lado se calcula cuánto es de la nota final. No hace falta que sumen 100.',
      'Si tu reglamento tiene Prácticas y Exámenes, agrúpalas: cada grupo tiene su peso, y puede dejar fuera sus notas más bajas.',
      'Marca como sustitutorio el examen que reemplaza a otro. Antes de guardar, mira a cuántos alumnos les cambia el promedio.',
    ],
    example:
      'Prácticas 40 y Exámenes 60. De cuatro prácticas no cuenta la más baja, y el sustitutorio reemplaza al peor examen.',
  },
  mocks: {
    steps: [
      'Toca «Crear simulacro», parte de una plantilla y pon el tiempo, los intentos y cuánto resta cada error.',
      'Arma sus áreas: en cada una eliges las categorías del banco, el nivel, cuántas preguntas salen y cuánto vale cada una.',
      'Publícalo, con fecha de inicio y de cierre si la necesitas. El alumno ve su puntaje por área y, si lo permites, su puesto.',
    ],
    example:
      '«Simulacro de admisión»: Matemática con 30 preguntas de 4 puntos y Lenguaje con 20 de 3, dos horas, y cada error resta 1.',
    notes: ['No cuenta para la nota del curso. Si tiene que contar, usa «Cuestionario».'],
  },
} satisfies Record<string, HowTo>;

/** La de un tipo de actividad o recurso, para quien arma el curso. Null: todavía no se escribió, y el botón no sale. */
export const guideForItem = (role: Role, type: string): HowTo | null =>
  role === 'TEACHER' || role === 'COORDINATOR'
    ? ((items as Partial<Record<string, HowTo>>)[type] ?? null)
    : null;
