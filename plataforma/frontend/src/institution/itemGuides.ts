import type { ItemType } from '../courses/api';
import type { Role } from './api';
import type { HowTo } from './guides';

/**
 * Cómo se usa cada actividad o recurso de un curso. La de una pantalla se busca por su dirección, en guides.ts;
 * esto vive dentro de un curso, así que se busca por su tipo. Dice qué hace, si pone nota y con qué se confunde.
 */
const items: Partial<Record<ItemType, HowTo>> = {
  LABEL: {
    steps: [
      'Escribe una frase o dos: una bienvenida, una indicación o un aviso.',
      'Se lee en la misma lista del curso, sin abrir nada. No pone nota ni cuenta para el avance.',
      '¿Es una lectura larga? Usa «Página», que tiene su propia pantalla.',
    ],
    example: '«Antes de la tarea, repasa el video de arriba».',
  },
  DOCUMENT: {
    steps: [
      'Sube tu archivo: PDF, Word, Excel, presentación o imagen.',
      'Decide si se puede descargar. Un PDF o una imagen se ve dentro del curso, casi a pantalla completa.',
      'Úsalo para lo que ya está diseñado. ¿Lo vas a corregir seguido o a repetir cambiando una palabra? Usa «Láminas». No pone nota.',
    ],
    example: 'Una infografía que ya hiciste en otro programa: la subes tal cual y todos la ven.',
  },
  VIDEO: {
    steps: [
      'Pega la dirección del video, de YouTube, Vimeo o Bunny.',
      'Si quieres, pon preguntas en el minuto que elijas: ahí el video se detiene.',
      'Elige cuánto hay que ver para darlo por hecho. No pone nota en el libro.',
    ],
    example: 'La clase grabada, con tres preguntas repartidas para que nadie la deje a la mitad.',
  },
  AUDIO: {
    steps: [
      'Sube un audio o grábalo aquí mismo.',
      'Si puedes, escribe lo que se dice: ayuda a quien no puede oírlo.',
      'El alumno lo escucha las veces que quiera. No pone nota.',
    ],
    example: 'Cómo se pronuncian las veinte palabras de la semana.',
  },
  LINK: {
    steps: [
      'Pega la dirección de la página, completa.',
      'Elige si se ve dentro del curso o en otra pestaña.',
      'Solo abre la página: no sabe qué hizo el alumno ahí ni pone nota. Si necesitas eso, usa «Herramienta externa».',
    ],
    example: 'La norma técnica publicada en la web del ministerio.',
  },
  TEXT: {
    steps: [
      'Escribe la lectura, o parte de una plantilla: lección, guía de laboratorio o bienvenida.',
      'Ordénala con títulos y listas, y agrega imágenes, enlaces o fórmulas.',
      'Se lee de corrido y se ve bien en el celular. Si son muchas partes, usa «Libro». No pone nota.',
    ],
    example: 'La guía de la primera semana, con lo que hay que leer y las fechas.',
  },
  FOLDER: {
    steps: [
      'Suelta aquí todos los archivos que van juntos.',
      'Ordénalos y di en una línea qué hay adentro.',
      'El alumno los baja de uno en uno o todos en un .zip. No pone nota.',
    ],
    example: 'Las diez cotizaciones de muestra del caso práctico.',
  },
  BOOK: {
    steps: [
      'Agrega los capítulos, o trae un Word y se separa solo por sus títulos.',
      'Escribe cada capítulo como una página.',
      'El alumno salta al que busca con el índice. Úsalo para muchas páginas de lectura. No pone nota.',
    ],
    example: 'El manual del curso, con un capítulo por tema.',
  },
  SLIDES: {
    steps: [
      'Parte de una plantilla y cambia las palabras, las fotos o las formas. Todo se arrastra.',
      'Duplica la lámina para hacer la siguiente. El alumno las pasa una por una, solo para mirar: no pone nota.',
      '¿Tu material ya está diseñado? Súbelo como «Archivo». ¿Son muchas páginas de lectura? Usa «Libro». Láminas es para algo con poco texto que harás aquí o corregirás después.',
    ],
    example:
      'Con «Foto para rotular», pones la foto de una bomba de agua y escribes encima el nombre de cada parte. Si te equivocas en uno, lo corriges aquí.',
  },
  FORUM: {
    steps: [
      'Escribe la pregunta o el caso.',
      'Elige cómo es: un tema para todos o preguntas y respuestas, y si hay que participar antes de leer a los demás.',
      'Unos responden a otros. Solo pone nota si tú lo pides. Para mostrar trabajos sin conversar, usa el «Muro».',
    ],
    example: 'Dudas de la unidad, donde los propios compañeros se ayudan.',
  },
  WALL: {
    steps: [
      'Escribe la consigna. Si lo necesitas, agrega columnas: temas, o los pasos de un proyecto.',
      'Decide si revisas cada publicación antes de que la vean, y quién puede pasarla a otra columna: solo tú o también quien la escribió.',
      'Cada quien publica un texto, una foto o un archivo, uno al lado del otro. Aquí no se discute, se muestra: para conversar está el «Foro». No pone nota: para calificar un trabajo está la «Tarea».',
    ],
    example:
      '«Tablero del proyecto»: cada idea empieza en «Ideas» y la pasan a «En marcha» y a «Listo».',
  },
  CHOICE: {
    steps: [
      'Escribe la pregunta y sus opciones.',
      'Si repartes grupos u horarios, pon cuántos entran en cada opción.',
      'Decide cuándo se ve el resultado. Es un voto por persona y no pone nota.',
    ],
    example: 'Elegir el tema del trabajo final entre cuatro, con cinco cupos cada uno.',
  },
  SURVEY: {
    steps: [
      'Parte de una plantilla o escribe tus preguntas.',
      'Decide si es anónima y hasta cuándo se responde.',
      'Mira las respuestas en «Resultados». Nada está bien ni mal: no pone nota.',
    ],
    example: 'Qué les costó más de la unidad y a qué ritmo quieren seguir.',
  },
  GLOSSARY: {
    steps: [
      'Agrega las primeras palabras con su significado.',
      'Decide si los alumnos también pueden agregar, y si las revisas antes.',
      'Se buscan por palabra y crecen con el curso. No pone nota.',
    ],
    example: 'El vocabulario técnico que aparece en las normas.',
  },
  LIVE: {
    steps: [
      'Pon el día, la hora y cuánto dura, y pega el enlace de Zoom, Meet o Teams.',
      'Si se repite, crea todas las clases de una vez.',
      'Queda en el calendario de cada alumno. Después puedes poner la grabación. No pone nota.',
    ],
    example: 'La asesoría de los miércoles antes del examen.',
  },
  GAME: {
    steps: [
      'Ponla en su módulo. Las preguntas se eligen en clase, al abrirla: de tus cuestionarios, de tu banco, o las escribes ahí mismo.',
      'El día de la clase, ábrela y muestra el código. Los alumnos entran desde su celular y todos responden la misma pregunta a la vez.',
      'Suma más quien acierta más rápido, pero no pone nota: es para repasar. Queda hecha al responder, y a quien faltó se la marcas tú.',
    ],
    example:
      'Una partida al final del módulo 2: quien participó ya puede pasar al módulo 3. Para evaluar con nota, usa «Cuestionario».',
  },
  ACTIVITY: {
    steps: [
      'Elige las preguntas de tu banco, una por una, o crea una nueva.',
      'Ordénalas: cada alumno las responde a su ritmo y ve al momento si acertó.',
      'Es para practicar: no pone nota. Si tiene que contar, usa «Cuestionario».',
    ],
    example: 'Seis preguntas al terminar la clase de fracciones, sin presión.',
  },
  PRACTICE: {
    steps: [
      'Elige una categoría del banco y el nivel para empezar.',
      'El alumno responde las que quiera y va subiendo de nivel.',
      'No pone nota. ¿Quieres que todos respondan las mismas? Usa «Actividad interactiva».',
    ],
    example: 'La categoría del examen de admisión, para que practiquen en vacaciones.',
  },
  QUIZ: {
    steps: [
      'Elige las preguntas del banco y cuánto vale cada una.',
      'Pon el tiempo, los intentos y cuándo se ven las respuestas.',
      'Se corrige solo y su nota va al libro del curso, con el peso que le des. Para repasar sin nota, usa «Actividad interactiva» o una «Partida en vivo».',
    ],
    example: 'El examen de la unidad: treinta minutos y un solo intento.',
  },
  TASK: {
    steps: [
      'Escribe qué hay que entregar, y si es un texto, un archivo o los dos.',
      'Pon la fecha límite y, si quieres, con qué puntos vas a calificar.',
      'Lees cada trabajo y le pones nota y comentario: va al libro del curso. Si solo quieres que todos vean lo de todos, usa el «Muro».',
    ],
    example: 'El informe de laboratorio en PDF, con fecha de cierre.',
  },
  SCORM: {
    steps: [
      'Sube el .zip que te dio el programa donde se hizo, como Storyline o iSpring.',
      'Pruébalo como lo verá el alumno.',
      'Se completa cuando el paquete dice que terminó. Su puntaje va al libro de notas solo si tú lo pides.',
    ],
    example: 'El módulo de seguridad que ya tenía la empresa.',
  },
  EXTERNAL: {
    steps: [
      'Pon los datos que te da la otra plataforma.',
      'Entra una vez para comprobar que abre.',
      'El alumno pasa sin otra clave y la herramienta avisa si terminó. Su nota va al libro solo si tú lo pides.',
    ],
    example: 'El simulador de circuitos del proveedor, con su puntaje.',
  },
  CERTIFICATE: {
    steps: [
      'Ponlo al final del curso: el alumno ve aquí cuánto le falta.',
      'Qué hay que cumplir y cómo se ve se elige en la pestaña «Certificado» del curso.',
      'Al cumplirlo, aquí mismo aparece su certificado. No pone nota.',
    ],
    example: '«Te falta aprobar el examen final», y al aprobarlo, el botón para descargarlo.',
  },
};

/** Las herramientas del curso que no son una actividad ni una entrada del menú. */
export const toolGuides = {
  /** La que se abre desde la cabecera del curso, sin ponerla en un módulo. */
  liveGame: {
    steps: [
      'Sirve para repasar en clase: todo el curso responde la misma pregunta a la vez. Marca de dónde salen las preguntas, o escríbelas ahí mismo, y pon el tiempo de cada una.',
      'Muestra el código en la pantalla. Cada alumno entra a «Mis cursos», toca «Partida en vivo» y lo escribe.',
      'Pasa las preguntas a tu ritmo. Suma más quien acierta más rápido, y al final sale el podio. No pone nota: para evaluar, usa un cuestionario.',
    ],
    example:
      'Diez minutos al final de la clase, con cinco preguntas de lo que acabas de explicar. ¿Quieres que cuente para abrir el siguiente módulo? Agrégala como actividad en «Contenido».',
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
      'Publícalo, con fecha de inicio y de cierre si la necesitas. El alumno ve su puntaje por área y, si lo permites, su puesto. No cuenta para la nota del curso.',
    ],
    example:
      '«Simulacro de admisión»: Matemática con 30 preguntas de 4 puntos y Lenguaje con 20 de 3, dos horas, y cada error resta 1.',
  },
} satisfies Record<string, HowTo>;

/** La de un tipo de actividad o recurso, para quien arma el curso. Null: todavía no se escribió, y el botón no sale. */
export const guideForItem = (role: Role, type: string): HowTo | null =>
  role === 'TEACHER' || role === 'COORDINATOR'
    ? ((items as Partial<Record<string, HowTo>>)[type] ?? null)
    : null;
