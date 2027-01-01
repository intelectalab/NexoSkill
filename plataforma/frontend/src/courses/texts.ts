import { dayOf, plainDay, when } from '../dates';
import { texts as sale } from '../sales/moduleTexts';
import type { Level } from '../theme/palette';
import type { ItemType, Lock } from './api';
import { conditionTexts } from './conditionTexts';
import type { MaterialKind } from './materials';

const credits = (n: number) => `${n.toLocaleString('es-PE')} ${n === 1 ? 'crédito' : 'créditos'}`;

export const texts = {
  loading: 'Abriendo…',
  retry: 'Volver a intentar',
  cancel: 'Cancelar',
  close: 'Cerrar',
  save: 'Guardar',
  remove: 'Quitar',
  up: 'Subir',
  down: 'Bajar',
  edit: 'Editar',
  types: {
    LABEL: ['Texto', 'Se lee directo en el curso, sin abrir nada. No pone nota.'],
    DOCUMENT: [
      'Archivo',
      'PDF, Word, Excel, presentación o imagen, tal como lo tienes. No pone nota.',
    ],
    VIDEO: ['Video', 'Un video que puede detenerse a preguntar. No pone nota.'],
    AUDIO: ['Audio', 'Una grabación tuya o un archivo, para escuchar. No pone nota.'],
    LINK: ['Enlace', 'Solo abre una página de otro sitio. No pone nota.'],
    TEXT: ['Página', 'Una sola lectura, que escribes aquí. No pone nota.'],
    FOLDER: ['Carpeta', 'Varios archivos juntos, para ver o descargar. No pone nota.'],
    BOOK: ['Libro', 'Una lectura larga, en capítulos con índice. No pone nota.'],
    SLIDES: ['Láminas', 'Láminas que solo se miran, sin responder nada. No pone nota.'],
    FORUM: ['Foro', 'El grupo conversa: unos responden a otros. Pone nota solo si tú lo pides.'],
    WALL: [
      'Muro para compartir',
      'Cada uno muestra un texto, una foto o un archivo, y todos lo ven. No pone nota.',
    ],
    CHOICE: ['Elección', 'Una sola pregunta, para votar o formar grupos. No pone nota.'],
    SURVEY: ['Encuesta', 'Varias preguntas para saber qué opinan. No pone nota.'],
    GLOSSARY: ['Glosario', 'Palabras del curso; el alumno también aporta. No pone nota.'],
    LIVE: [
      'Clase en vivo',
      'Una videollamada por Zoom, Meet o Teams, con su día y su hora. No pone nota.',
    ],
    GAME: [
      'Partida en vivo',
      'Un juego con reloj: todos a la vez en clase, o programada, cada uno cuando puede. No pone nota.',
    ],
    ACTIVITY: [
      'Actividad interactiva',
      'Preguntas y juegos que eliges tú, para practicar. No pone nota.',
    ],
    PRACTICE: [
      'Práctica por niveles',
      'El alumno practica una categoría y elige hasta dónde llegar. No pone nota.',
    ],
    QUIZ: ['Cuestionario', 'Preguntas con tiempo e intentos, que se corrigen solas. Pone nota.'],
    TASK: ['Tarea', 'Entregan un trabajo y tú lo calificas. Pone nota.'],
    SCORM: [
      'Paquete SCORM',
      'Un .zip hecho en otro programa, como Storyline. Pone nota si el paquete la manda.',
    ],
    EXTERNAL: [
      'Herramienta externa',
      'Un laboratorio o simulador de otra plataforma. Pone nota si la herramienta la manda.',
    ],
    CERTIFICATE: [
      'Certificado',
      'Dice cuánto le falta al alumno y se entrega al cumplirlo. No pone nota.',
    ],
  } satisfies Record<ItemType, [string, string]>,
  /** Los tres grupos de «Añadir actividad o recurso». */
  families: [
    {
      name: 'Recursos',
      detail: 'Para compartir material',
      types: [
        'LABEL',
        'DOCUMENT',
        'VIDEO',
        'AUDIO',
        'LINK',
        'TEXT',
        'FOLDER',
        'BOOK',
        'SLIDES',
        'SCORM',
        'EXTERNAL',
      ],
    },
    {
      name: 'Actividades para participar',
      detail: 'El alumno opina, pregunta o comparte',
      types: ['FORUM', 'WALL', 'CHOICE', 'SURVEY', 'GLOSSARY', 'LIVE', 'GAME'],
    },
    {
      name: 'Actividades para practicar y evaluar',
      detail: 'Con o sin nota',
      types: ['ACTIVITY', 'PRACTICE', 'QUIZ', 'TASK', 'CERTIFICATE'],
    },
  ] satisfies { name: string; detail: string; types: ItemType[] }[] as {
    name: string;
    detail: string;
    types: ItemType[];
  }[],
  index: 'Índice del curso',
  add: {
    title: (section: string) => `Añadir a «${section}»`,
    search: 'Buscar',
    placeholder: 'Por ejemplo, video o votar',
    often: 'Lo que más usas',
    nothing: 'No hay nada con ese nombre. Prueba con otra palabra.',
    /** Con qué otras palabras se busca. No se ven. */
    also: { VIDEO: 'video quiz videoquiz preguntas en el video' } as Partial<
      Record<ItemType, string>
    >,
    // La de antes, «Uno de los N tipos», se entendía al revés: parecía uno de N tipos de actividad
    activity: (n: number) =>
      `Preguntas que eliges de tu banco, de ${String(n)} tipos. No pone nota.`,
    games: ['Juegos que enseñan', 'Explorar y decidir'] as string[],
    gameNote: 'Se arma aquí mismo. No pone nota.',
    whenTo: (name: string) => `Cuándo usar ${name}`,
    /**
     * Cuándo conviene cada uno y un ejemplo de verdad. Se abre con el botón de información
     * en «Añadir actividad o recurso»: la línea corta dice qué es, esto dice cuándo usarlo.
     * Cada texto nombra el tipo con el que se confunde, que es la duda real de un profesor.
     */
    help: {
      LABEL:
        'Para una nota corta entre dos actividades, sin que el alumno tenga que abrir nada. A diferencia de «Página», que es una lectura con su propia pantalla. Por ejemplo: «Antes de la tarea, repasa el video de arriba».',
      DOCUMENT:
        'Para entregar un documento tal cual está. Los PDF y las imágenes se ven dentro del curso; el resto se descarga. A diferencia de «Página», que se escribe aquí y se lee en el celular sin bajar nada. Por ejemplo: el formato oficial de informe que deben usar.',
      VIDEO:
        'Para un video con preguntas que aparecen en el camino, y saber quién lo vio entero. A diferencia de «Audio», que es solo sonido. Por ejemplo: la clase grabada, con tres preguntas repartidas para que nadie la deje a la mitad.',
      AUDIO:
        'Para una grabación: tu explicación, una pronunciación o una entrevista. A diferencia de «Video», no distrae con imagen y pesa mucho menos. Por ejemplo: cómo se pronuncian las veinte palabras de la semana.',
      LINK: 'Para mandar a una página de otro sitio. A diferencia de «Herramienta externa», no guarda nota ni sabe si lo hizo. Por ejemplo: la norma técnica publicada en la web del ministerio.',
      TEXT: 'Para una lectura que el alumno recorre de arriba abajo, con sus apartados. A diferencia de «Archivo», que es un documento ya hecho, esto se escribe aquí, se lee dentro del curso y se ve bien en el celular. Por ejemplo: la guía de la primera semana, con lo que hay que leer y las fechas.',
      FOLDER:
        'Para varios archivos que van juntos y se consultan como un paquete. A diferencia de poner un «Archivo» por cada uno, no llena el módulo de filas. Por ejemplo: las diez cotizaciones de muestra del caso práctico.',
      BOOK: 'Para un material largo que el alumno consulta por partes y al que vuelve. A diferencia de «Página», que es una sola lectura, el libro tiene índice y el alumno salta al capítulo que busca. Por ejemplo: el manual del curso, con un capítulo por tema.',
      SLIDES:
        'Para explicar algo paso a paso con imágenes, donde el alumno avanza de una en una. A diferencia de «Página», que se lee de corrido, y de «Libro», que tiene índice y capítulos. Por ejemplo: las ocho señales de tránsito que entran en el examen, una por lámina.',
      FORUM:
        'Para preguntas y respuestas encadenadas, donde unos contestan a otros. A diferencia del «Muro», que son aportes sueltos. Por ejemplo: dudas de la unidad, donde los propios compañeros se ayudan.',
      WALL: 'Para que cada alumno ponga algo y vea lo de los demás, uno al lado del otro. A diferencia del «Foro», aquí no se discute: se muestra. Por ejemplo: cada uno sube la foto de un puente de su ciudad y dice qué estructura tiene.',
      CHOICE:
        'Para decidir algo entre todos o repartir a la clase. A diferencia de «Encuesta», que son varias preguntas de opinión, esto es una sola y se ve cómo va quedando. Por ejemplo: elegir el tema del trabajo final entre cuatro, con cinco cupos cada uno.',
      SURVEY:
        'Para recoger opiniones de varias preguntas, sin nota y sin respuesta correcta. A diferencia de «Elección», que decide algo, esto solo escucha. Por ejemplo: qué les costó más de la unidad y a qué ritmo quieren seguir.',
      GLOSSARY:
        'Para los términos del curso, y que el alumno también aporte los suyos. A diferencia de ponerlos en una «Página», aquí se buscan por palabra y crecen con el curso. Por ejemplo: el vocabulario técnico que aparece en las normas.',
      LIVE: 'Para una clase por Zoom, Meet o Teams con su fecha, que queda en el calendario del alumno. A diferencia de pegar el enlace en un «Texto», avisa cuándo es y recuerda que se acerca. Por ejemplo: la asesoría de los miércoles antes del examen.',
      GAME: 'Un juego de preguntas con reloj, puntos y podio. En clase, tú la abres y todos responden a la vez. Programada, cada alumno la juega solo entre las fechas que pongas. Queda hecha al responder, así que puede ser condición para abrir lo que sigue. A diferencia de «Cuestionario», no pone nota. Por ejemplo: diez preguntas para cerrar el módulo 2 antes de pasar al 3.',
      ACTIVITY:
        'Para que practiquen lo recién visto con preguntas que eliges tú una por una de tu banco, sin que cuenten para la nota. A diferencia de «Práctica por niveles», donde eliges una categoría y el alumno decide hasta dónde llegar; y de «Cuestionario», que lleva tiempo, intentos y nota. Por ejemplo: seis preguntas al terminar la clase de fracciones, sin presión.',
      PRACTICE:
        'Para que cada alumno practique a su ritmo: eliges la categoría y el nivel de partida, y el sistema le sirve preguntas mientras quiera seguir. A diferencia de «Actividad interactiva», donde las preguntas las eliges tú y son las mismas para todos. Por ejemplo: dejar abierta la categoría del examen de admisión para que practiquen en vacaciones.',
      QUIZ: 'Para evaluar con nota, con su tiempo y sus intentos. A diferencia de «Actividad interactiva» y «Práctica por niveles», que son para practicar, esto cuenta para el promedio. Por ejemplo: el examen de la unidad, treinta minutos y un solo intento.',
      TASK: 'Para que entreguen un archivo y tú lo califiques, con tu retroalimentación. A diferencia del «Cuestionario», que se corrige solo, aquí lees cada trabajo. Por ejemplo: el informe de laboratorio en PDF, con fecha de cierre.',
      SCORM:
        'Para contenido hecho en un programa de autor como Storyline o iSpring, que trae su propia nota. A diferencia de «Herramienta externa», el paquete vive aquí dentro. Por ejemplo: el módulo de seguridad que ya tenía la empresa.',
      EXTERNAL:
        'Para un laboratorio o simulador de otra plataforma que devuelve la nota al curso. A diferencia de «Enlace», que solo abre una página, esto sí registra lo que hizo. Por ejemplo: el simulador de circuitos del proveedor, con su puntaje.',
      CERTIFICATE:
        'Para que el alumno vea qué le falta y reciba su certificado al cumplirlo. Por ejemplo: al final del curso, para que sepa cuánto le queda.',
    } satisfies Record<ItemType, string>,
    kinder:
      'En un curso de kinder van solo cosas que un niño puede usar sin salir ni escribir a otros: sin foros, enlaces ni exámenes.',
  },
  share: {
    title: 'Comparte con tus alumnos',
    placeholder: 'Escribe un mensaje o pega un enlace, un video o su código…',
    attach: 'Adjuntar archivos',
    where: 'En',
    publish: 'Publicar',
    formal: '¿Es un comunicado? Ponlo como anuncio',
    preview: (what: string) => `Se publicará: ${what}`,
    sending: 'subiendo',
    text: 'Texto',
    video: 'Video',
    videoOf: (site: string) => `Video de ${site}`,
    recording: 'Grabación de voz',
    recordingFile: 'grabacion.webm',
    noPackages:
      'Un paquete .zip se agrega desde «Editar»: arrástralo a su módulo o elige «Paquete SCORM».',
    noVideos: 'Un video se comparte pegando su enlace de YouTube, Vimeo o Bunny.',
    tooMany: (n: number) => `Se comparten hasta ${String(n)} archivos a la vez.`,
    broken: (name: string) => `Quita «${name}» para poder compartir.`,
    shown: 'Listo. Tus alumnos ya lo ven y recibieron un solo aviso.',
    asDraft: 'Guardado en el curso. Está oculto: tus alumnos lo verán cuando lo muestres.',
    withChanges:
      'Guardado en el curso, sin avisar todavía. Tus alumnos lo verán al terminar de revisarse el archivo o al mostrar los cambios que esperan.',
  },
  material: {
    title: 'Crear material con IA',
    what: '¿Qué necesitas?',
    kinds: {
      LESSON: ['Lección', 'Explica un tema paso a paso, con un ejemplo'],
      STORY: ['Cuento', 'Historia corta con frases simples'],
      WORKSHEET: ['Ficha de práctica', 'Ejercicios para resolver, con sus respuestas al final'],
      GUIDE: ['Guía de estudio', 'Resumen, ideas clave y preguntas para repasar'],
      CASE: ['Caso práctico', 'Una situación real con preguntas para decidir'],
      PLAN: ['Sesión de clase', 'Inicio, desarrollo y cierre, con materiales y tiempos'],
      QUESTIONS: ['Preguntas', 'Para el banco de este curso'],
    } satisfies Record<MaterialKind, [string, string]>,
    topic: 'Tema',
    topics: {
      KINDER: 'Por ejemplo, los animales de la granja',
      PRIMARY: 'Por ejemplo, el ciclo del agua',
      SCHOOL: 'Por ejemplo, el ciclo del agua',
      HIGHER: 'Por ejemplo, circuitos en serie',
      ACADEMY: 'Por ejemplo, el ciclo del agua',
      CENTER: 'Por ejemplo, el ciclo del agua',
      COMPANY: 'Por ejemplo, trabajo en altura',
    } satisfies Record<Level, string>,
    noTopic: 'Escribe el tema.',
    reader: 'Para quién',
    length: 'Extensión',
    lengths: { SHORT: 'Corta', MEDIUM: 'Media', LONG: 'Larga' },
    source: 'Material de apoyo (opcional)',
    sourcePlaceholder: 'Pega tu texto y la IA usará solo eso.',
    privacy: 'No pegues nombres, notas ni datos de alumnos.',
    cost: (n: number, left: number) =>
      left === Infinity
        ? 'Se paga con la cuenta de IA de tu institución. No gasta créditos.'
        : `Cuesta ${credits(n)}. Después quedarán ${left.toLocaleString('es-PE')}.`,
    short: (n: number, left: number) => `Cuesta ${credits(n)} y quedan ${credits(left)}.`,
    create: 'Crear borrador',
    writing: 'Escribiendo…',
    example: 'Ver un ejemplo gratis',
    draft: 'Borrador.',
    review: 'Léelo y corrígelo. Nada se publica sin tu revisión.',
    name: 'Título',
    content: 'Contenido',
    add: 'Ya lo revisé, agregar al curso',
    insert: 'Ya lo revisé, ponerlo en el texto',
    drawing: 'Dibujo',
    drawingHint: 'Va arriba del texto. Toca otra vez el elegido para no llevar ninguno.',
    change: 'Cambiar el pedido',
  },
  categories: {
    link: 'Categorías',
    title: 'Categorías',
    detail:
      'Agrupan los cursos del catálogo, en este orden. Una puede ir dentro de otra: «Ciencias › Química». Elegir «Ciencias» al vender o al anunciar incluye también las que tiene dentro.',
    drag: 'Arrastra para cambiar el orden',
    parent: 'Va dentro de',
    noParent: 'Ninguna: es una principal',
    hasInside: 'Tiene otras dentro: por eso no puede ir dentro de otra.',
    none: 'Todavía no hay ninguna. Escribe la primera aquí abajo.',
    courses: (n: number) =>
      n === 0 ? 'Ningún curso' : n === 1 ? '1 curso' : `${String(n)} cursos`,
    edit: 'Cambiar',
    up: 'Subir',
    down: 'Bajar',
    remove: 'Eliminar',
    fresh: 'Nueva categoría',
    add: 'Agregar',
    close: 'Cerrar',
    editTitle: 'Cambiar categoría',
    name: 'Nombre',
    nameHint: (n: number) =>
      n === 1 ? 'Cambia también en su curso.' : `Cambia también en sus ${String(n)} cursos.`,
    drawing: 'Dibujo',
    drawingHint: 'Sin elegir, sale la imagen de su primer curso.',
    save: 'Guardar',
    removeTitle: (name: string) => `¿Eliminar «${name}»?`,
    removeDetail: 'Ningún curso la usa.',
    removeAction: 'Eliminar categoría',
    // Al crear una que se parece a otra
    alikeLabel: 'Ya hay una parecida',
    exists: (name: string, n: number) =>
      `Ya existe «${name}» ${n === 0 ? 'sin cursos' : n === 1 ? 'con 1 curso' : `con ${String(n)} cursos`}.`,
    wanted: (n: number) => (n === 1 ? '¿Querías esa?' : '¿Querías una de esas?'),
    use: (name: string) => `Usar «${name}»`,
    createAnyway: (name: string) => `Crear «${name}» igual`,
    // Unir
    merge: 'Unir con otra',
    mergeTitle: (name: string) => `Unir «${name}» con otra`,
    mergeInto: '¿Con cuál?',
    mergePick: 'Elige una categoría',
    /** Se quiso eliminar una que no está vacía. */
    mergeFirst: (name: string, courses: number, inside: number) =>
      `«${name}» tiene ${[
        courses > 0 && (courses === 1 ? '1 curso' : `${String(courses)} cursos`),
        inside > 0 &&
          (inside === 1 ? 'otra categoría dentro' : `otras ${String(inside)} categorías dentro`),
      ]
        .filter(Boolean)
        .join(
          ' y ',
        )}, y por eso no se elimina. Únela con otra. O cambia de categoría lo que tiene y después elimínala.`,
    willMove: (n: number, into: string, total: number) =>
      n === 0
        ? 'No tiene cursos que pasar.'
        : `${n === 1 ? 'Pasa 1 curso' : `Pasan ${String(n)} cursos`} a «${into}», que queda con ${String(total)}.`,
    willNest: (n: number, into: string) =>
      n === 1
        ? `La categoría que tiene dentro pasa a estar en «${into}».`
        : `Las ${String(n)} categorías que tiene dentro pasan a estar en «${into}».`,
    /** Lo que apunta a una categoría: «2 planes de venta y 1 anuncio». */
    uses: (u: Record<string, number>) => {
      const parts = (
        [
          ['plans', '1 plan de venta', 'planes de venta'],
          ['bundles', '1 paquete', 'paquetes'],
          ['announcements', '1 anuncio', 'anuncios'],
          ['popups', '1 aviso emergente', 'avisos emergentes'],
          ['words', '1 lista de palabras de la IA', 'listas de palabras de la IA'],
          ['interests', '1 interés de los alumnos', 'intereses de los alumnos'],
          ['tests', '1 prueba de nivel', 'pruebas de nivel'],
        ] as const
      ).flatMap(([key, one, many]) => {
        const n = u[key] ?? 0;
        return n === 0 ? [] : [n === 1 ? one : `${String(n)} ${many}`];
      });
      const last = parts.pop() ?? '';
      return parts.length === 0 ? last : `${parts.join(', ')} y ${last}`;
    },
    willCarry: (what: string, into: string) =>
      `También pasa a «${into}» lo que usaba esta categoría: ${what}.`,
    willSell: (into: string) =>
      `Lo que vendía esta categoría venderá todos los cursos de «${into}».`,
    willEnter: (into: string, what: string) =>
      `Sus cursos se venden también en lo que ya vende «${into}»: ${what}.`,
    keeps: 'Nadie pierde lo que ya compró ni su acceso.',
    forever: (name: string) => `«${name}» desaparece. No se puede deshacer.`,
    mergeAction: 'Sí, unirlas',
    /** Al ponerla dentro de otra que ya se usa, o al sacarla. */
    joins: (mother: string, what: string) =>
      `«${mother}» ya se usa en ${what}: también valdrá para los cursos de esta.`,
    leaves: (mother: string, what: string) =>
      `«${mother}» se usa en ${what}: dejará de valer para los cursos de esta.`,
  },
  list: {
    title: 'Cursos',
    mine: 'Mis cursos',
    search: 'Buscar curso',
    create: 'Crear curso',
    howTo: 'Toca la imagen o el nombre para entrar.',
    category: 'Categoría',
    allCategories: 'Todas las categorías',
    state: 'Estado',
    states: {
      '': 'Activos y ocultos',
      ACTIVE: 'Activos',
      DRAFT: 'Ocultos',
      OVER: 'Terminados',
      TEMPLATE: 'Cursos patrón',
      WEB: 'En la página pública',
    },
    onWeb: 'En la página pública',
    onWebFirst: 'En la página pública, entre los primeros',
    putOnWeb: 'Mostrar en la página pública',
    takeOffWeb: 'Quitar de la página pública',
    one: 'curso',
    many: 'cursos',
    template: 'Patrón',
    makeTemplate: 'Convertir en patrón',
    dropTemplate: 'Quitar de los patrones',
    noTemplates:
      'Todavía no hay cursos patrón. En las acciones de un curso, elige «Convertir en patrón».',
    actions: (title: string) => `Acciones de ${title}`,
    editIt: 'Editar',
    duplicate: 'Duplicar',
    archive: 'Archivar',
    restore: 'Sacar del archivo',
    archiveTitle: (title: string) => `¿Archivar «${title}»?`,
    archiveDetail:
      'Pasa a «Terminados», sale del catálogo y ya no recibe a nadie. Sus alumnos conservan lo que podían ver. Puedes sacarlo del archivo cuando quieras.',
    archiveAction: 'Sí, archivar',
    destroy: 'Eliminar',
    destroyTitle: (title: string) => `¿Eliminar «${title}» para siempre?`,
    destroyDetail:
      'Se borran sus materiales, entregas, notas y avance, y no se podrán recuperar. Sus preguntas pasan al banco general. Si solo quieres que no aparezca, archívalo.',
    destroyAction: 'Sí, eliminar para siempre',
    archived: 'Archivado',
    over: 'Terminado',
    scheduled: (at: string) => `Se muestra el ${when(at)}`,
    group: 'avance del grupo',
    groupProgress: (n: number) => `${String(n)} % de avance del grupo`,
    noFilter: 'Ningún curso coincide con lo que elegiste.',
    empty: 'Todavía no hay cursos. Crea el primero.',
    emptyTeacher: 'Todavía no dictas ningún curso. Crea uno o pide al administrador que te asigne.',
    noResults: 'Ningún curso coincide con tu búsqueda.',
    students: (n: number) => (n === 1 ? '1 alumno' : `${String(n)} alumnos`),
    draft: 'Oculto',
    changes: 'Cambios por mostrar',
    published: 'Visible',
    open: 'Abrir',
  },
  card: {
    unnamed: 'Curso sin nombre',
    modules: (n: number) => (n === 1 ? '1 módulo' : `${String(n)} módulos`),
    hours: (n: number) => (n === 1 ? '1 hora' : `${String(n)} horas`),
    starts: (short: string, day: string) => `${day < dayOf() ? 'Empezó' : 'Empieza'} el ${short}`,
    self: 'A su ritmo',
    mocks: 'Solo simulacros',
    goals: 'Lo que aprenderás',
    difficulties: { BASIC: 'Básico', MIDDLE: 'Intermedio', ADVANCED: 'Avanzado' },
  },
  copy: {
    title: (name: string) => `Duplicar «${name}»`,
    detail:
      'Se copia todo lo armado: módulos, actividades, preguntas propias, reglas, pesos, certificado y precio. No se copian alumnos, entregas ni notas. La copia nace oculta.',
    name: 'Nombre del curso nuevo',
    suggested: (name: string) => `${name.slice(0, 150)} (copia)`,
    starts: 'Empieza (opcional)',
    startsHint: (from: string) =>
      `El original empieza el ${plainDay(from)}. Todas las fechas se corren los mismos días.`,
    action: 'Duplicar',
  },
  editor: {
    more: 'Más',
    back: 'Mis cursos',
    // Las caras de las notas, dentro de la misma pestaña
    views: { waiting: 'Por calificar', book: 'Libro de notas', weights: 'Pesos y reglas' },
    tabs: {
      content: 'Contenido',
      evaluations: 'Evaluaciones',
      grades: 'Calificaciones',
      people: 'Participantes',
      announcements: 'Anuncios',
      bank: 'Banco',
      attendance: 'Asistencia',
      day: 'Agenda del día',
      areas: 'Avances por área',
      certificate: 'Certificado',
      report: 'Informes',
      settings: 'Ajustes',
    },
    share: 'Compartir',
    mode: 'Modo edición',
    shownNow: 'Listo. Tus alumnos ya lo ven.',
    hiddenNow: 'Oculto para los alumnos',
    waits: 'Tus cambios esperan a que los muestre quien tiene ese permiso.',
    emptyCourse: 'El curso está vacío.',
    emptyCourseDetail:
      'Activa el modo edición para añadir actividades y recursos, o comparte algo aquí arriba.',
    emptyCourseWait: 'Todavía no tiene contenido.',
    startEditing: 'Activar edición',
    count: (n: number) => (n === 1 ? '1 elemento' : `${String(n)} elementos`),
    addSection: 'Agregar módulo',
    newSection: (n: number) => `Módulo ${String(n)}`,
    sectionName: 'Nombre del módulo',
    hide: 'Ocultar',
    show: 'Mostrar',
    hiddenSection: 'Oculto',
    hiddenDetail: 'Oculto: tus alumnos no verán nada de este módulo.',
    deleteSection: 'Quitar módulo',
    deleteSectionDetail: 'Se quitan también sus elementos. Los alumnos dejan de verlos.',
    emptySection: 'Este módulo está vacío.',
    addItem: 'Añadir actividad o recurso',
    write: 'Crear con IA',
    bring: 'Traer de otro curso',
    copy: 'Duplicar',
    drag: 'Arrastra para mover el módulo',
    seeCourse: 'Ver como alumno',
    dropHere: 'o arrastra archivos hasta aquí',
    receiving: 'Subiendo…',
    waiting: (n: number) => `${String(n)} por revisar`,
    deleteItem: 'Quitar elemento',
    deleteItemDetail: 'Los alumnos dejan de verlo.',
    hidden: 'Oculto',
    optional: 'Opcional',
    opens: (iso: string) => `Se abre el ${when(iso)}`,
    closes: (iso: string) => `Cierra el ${when(iso)}`,
    after: (title: string) => `Después de «${title}»`,
  },
  /** Elegir un curso entre todos. */
  finder: {
    change: 'Cambiar',
    template: 'Patrón',
    starts: (on: string) => `Empieza el ${on}`,
    nothing: 'Ningún curso coincide con tu búsqueda.',
    some: (shown: number, total: number) =>
      `Se muestran ${String(shown)} de ${String(total)} cursos. Escribe para encontrar el tuyo.`,
    total: (n: number, searched: boolean) =>
      searched
        ? n === 1
          ? '1 curso encontrado'
          : `${String(n)} cursos encontrados`
        : n === 1
          ? '1 curso en total'
          : `${String(n)} cursos en total`,
  },
  /** Una pestaña del curso apagada, dicho donde se arma lo que va en ella. */
  tabOff: {
    off: {
      mocks:
        'La pestaña «Simulacros» está apagada en los ajustes de este curso: tus alumnos no los ven.',
      practice:
        'La pestaña «Practicar» está apagada en los ajustes de este curso: tus alumnos no practican estos temas.',
    },
    turn: { mocks: 'Encender «Simulacros»', practice: 'Encender «Practicar»' },
    on: {
      mocks: 'La pestaña «Simulacros» ya está encendida. Tus alumnos la ven cuando publicas uno.',
      practice:
        'La pestaña «Practicar» ya está encendida. Tus alumnos la ven cuando un tema tiene preguntas publicadas.',
    },
  },
  bring: {
    title: (section: string) => `Traer a «${section}»`,
    anywhere: 'Traer contenido de otro curso',
    goes: (title: string) => `«${title}» va a`,
    fresh: (title: string) => `Un módulo nuevo: «${title}»`,
    detail: 'Se copian con sus ajustes y sus preguntas. No vienen alumnos, entregas ni notas.',
    course: 'Curso',
    choose: 'Búscalo por su nombre o su código.',
    none: 'Todavía no tienes otro curso de donde traer.',
    empty: 'Ese curso no tiene nada que se pueda traer aquí.',
    whole: (title: string) => `Todo: ${title}`,
    dates: 'Las fechas que ya pasaron se quitan.',
    action: (n: number) =>
      n === 0 ? 'Traer' : n === 1 ? 'Traer 1 elemento' : `Traer ${String(n)} elementos`,
    tooMany: 'Trae hasta 50 a la vez.',
  },
  seeing: {
    note: 'Así lo ve quien recién empieza. Nada de lo que hagas aquí se guarda.',
    draft: 'Incluye los cambios que tus alumnos todavía no ven.',
    back: 'Volver a editar',
    empty: 'Todavía no hay nada que tus alumnos puedan ver.',
  },
  item: {
    save: 'Guardar en el curso',
    see: 'Ver como alumno',
    kept: (time: string) => `Borrador guardado en este navegador a las ${time}`,
    resumed: 'Seguimos donde lo dejaste.',
    restart: 'Empezar de nuevo',
    begin: 'Elige una plantilla:',
    /** En un cuestionario no son formas de mostrarlo: fijan intentos, tiempo y corrección. */
    beginRules: 'Elige sus reglas:',
    whereToBegin: 'Elige una plantilla',
    template: 'Elige una plantilla',
    blank: 'En blanco',
    blankDetail: 'Tú la armas',
    replace: (name: string) => `¿Empezar con «${name}»?`,
    replaceDetail: 'Cambia lo que ya escribiste por lo de la plantilla.',
    replaceAction: 'Sí, cambiarlo',
    surveyParts: {
      questions: 'Preguntas',
      student: 'Vista del alumno',
      results: 'Resultados',
    },
    noResults: 'Los resultados aparecen aquí cuando el curso está visible y alguien responde.',
    examples: {
      LABEL: 'Antes de empezar',
      DOCUMENT: 'Reglamento de seguridad',
      VIDEO: 'Cómo ponerse el arnés',
      AUDIO: 'Entrevista a un supervisor',
      LINK: 'Portal del Ministerio de Trabajo',
      TEXT: 'Tus derechos y tus deberes',
      FOLDER: 'Formatos para imprimir',
      BOOK: 'Manual de trabajo en altura',
      SLIDES: 'Señales que debes conocer',
      FORUM: 'Un riesgo que nadie señaló',
      WALL: 'Fotos de tu área de trabajo',
      CHOICE: 'Horario de la clase de dudas',
      SURVEY: '¿Qué te pareció el curso?',
      GLOSSARY: 'Palabras del curso',
      LIVE: 'Clase de dudas',
      GAME: 'Repaso del módulo 2',
      ACTIVITY: 'Reconoce el riesgo',
      PRACTICE: 'Practica: señales',
      QUIZ: 'Prueba del módulo 1',
      TASK: 'Inspecciona tu área',
      SCORM: 'Seguridad en el laboratorio',
      EXTERNAL: 'Laboratorio virtual: titulación',
      CERTIFICATE: 'Certificado',
    } satisfies Record<ItemType, string>,
    title: 'Título',
    text: 'Texto',
    url: 'Dirección',
    urlHint: 'Completa, empezando con https://',
    show: 'Cómo se abre',
    shows: {
      PAGE: 'En la misma página del curso',
      WINDOW: 'En una ventana sobre el curso',
      TAB: 'En otra pestaña',
      SAME: 'Saliendo del curso',
    },
    showRefused:
      'Este sitio no se deja mostrar dentro de otra página: tus alumnos verán un botón para abrirlo aparte.',
    about: 'Descripción (opcional)',
    linkAbout: 'Qué va a encontrar ahí y para qué le sirve.',
    fileAbout: 'Qué es y qué debe mirar primero.',
    folderAbout: 'Qué hay en la carpeta y en qué orden conviene verlo.',
    practiceAbout: 'Qué conviene repasar antes.',
    transcript: 'Transcripción (opcional)',
    transcriptHint: 'Lo que se dice en el audio. Ayuda a quien no puede oírlo.',
    files: 'Archivos',
    choose: 'Elegir archivo',
    drop: 'Arrastra tu archivo aquí',
    upTo: (mb: number) => `Hasta ${String(mb)} MB`,
    preview: {
      looking: 'Mirando cómo se presenta ese sitio…',
      nothing: 'Ese sitio no dice cómo presentarse. El enlace funciona igual.',
      remove: 'Quitar la tarjeta del sitio',
    },
    dropHint: 'PDF, Word, Excel, presentación, imagen o texto',
    dropAll: 'Arrastra tus archivos aquí',
    dropAllHint: 'Puedes soltar varios a la vez',
    dropAudio: 'Arrastra tu audio aquí',
    audioKinds: 'Un archivo de audio, o grábalo abajo',
    recordingName: 'Grabación',
    download: 'Permitir descargarlo',
    downloadHint:
      'Sin esto, un PDF o una imagen solo se mira en pantalla. No impide que alguien guarde una copia.',
    downloads: 'Permitir descargarlos',
    downloadsHint:
      'Sin esto, los PDF y las imágenes solo se miran en pantalla. Un Word o un Excel sí se descarga: aquí solo se ve el texto del Word.',
    up: (name: string) => `Subir: ${name}`,
    down: (name: string) => `Bajar: ${name}`,
    pages: 'Capítulos',
    page: (n: number) => `Capítulo ${String(n)}`,
    pageTitle: 'Título del capítulo',
    pageBody: 'Contenido',
    untitled: 'Sin título todavía',
    addPage: 'Agregar capítulo',
    removePage: 'Quitar capítulo',
    dropWord: 'Trae un Word',
    dropWordHint: 'Lo separa en capítulos por sus títulos (.docx)',
    reading: 'Leyendo el documento…',
    broughtChapters: (n: number, images: number) =>
      `${n === 1 ? 'Se agregó 1 capítulo.' : `Se agregaron ${String(n)} capítulos.`}${images > 0 ? ' Las imágenes no se traen: agrégalas en cada capítulo.' : ''}`,
    tooManyChapters: (max: number) =>
      `Un libro tiene hasta ${String(max)} capítulos: el resto quedó fuera.`,
    uploading: 'Subiendo…',
    scanning: 'Revisando que no tenga virus…',
    infected: 'Este archivo tenía un virus y se eliminó. Sube otro.',
    repeat: 'Se repite',
    repeats: { '': 'No, es una sola', WEEK: 'Cada semana', TWICE: 'Dos veces por semana' },
    times: 'Cuántas clases en total',
    second: 'La segunda clase de la semana',
    settings: 'Ajustes',
    section: 'Módulo',
    visible: 'Visible para los alumnos',
    visibleHint: 'Es lo mismo que publicar. Sin marcar, los alumnos no lo ven.',
    whoSees: 'Quién lo ve',
    audience: { ALL: 'Todos los del curso', SOME: 'Solo algunas secciones' },
    whichGroups: 'Qué secciones',
    someNote: 'No cuenta para el avance, porque no todos lo ven.',
    required: 'Obligatoria',
    requiredHint: 'Cuenta para el avance y, si el curso lo da, para el certificado.',
    comments: 'Permitir comentarios',
    completion: 'Se completa',
    passes: 'Al aprobarlo',
    passesVideo: 'Al aprobar sus preguntas',
    sent: 'Al entregarlo, con cualquier nota',
    minPercent: 'Se aprueba con, en %',
    minPercentHint: 'De 1 a 100. Vacío: la nota de aprobar del curso.',
    completions: {
      READ: 'Al llegar al último capítulo',
      VIEW: 'Al abrirlo',
      MANUAL: 'Cuando el alumno lo marca',
    },
    forumCompletions: { POST: 'Con 1 aporte', BOTH: 'Con 1 aporte y 1 respuesta a otro' },
    wholeVideo: 'Al verlo hasta el final',
    minVideo: (n: number) => `Al ver el ${String(n)} %`,
    fixedCompletions: {
      ACTIVITY: 'Al terminar la actividad',
      QUIZ: 'Al enviar el cuestionario',
      TASK: 'Al entregar la tarea',
      PRACTICE: 'Al terminar una práctica de esa categoría y nivel',
      WALL: 'Al publicar en el muro',
      GLOSSARY: 'Al agregar una palabra; si no se puede, al abrirlo',
      CHOICE: 'Al votar',
      SURVEY: 'Al responder',
      LIVE: 'Al entrar a la clase o ver la grabación',
      GAME: 'Al responder en la partida. A quien faltó se la marcas tú',
      SCORM: 'Cuando el paquete dice que terminó o aprobó',
      EXTERNAL: 'Cuando la herramienta avisa que terminó. Sin nota, al abrirla',
    } as Partial<Record<ItemType, string>>,
    opensAt: 'Abre (opcional)',
    opensAtHint: 'Antes de esa fecha se ve el nombre, pero no se abre. Vacío: se abre desde ya.',
    closesAt: 'Cierra (opcional)',
    closesAtHint: 'Después ya no se abre para quien no lo hizo. Vacío: sin plazo.',
    after: 'Qué hay que terminar antes',
    afterHint: 'Para que vayan en orden. Mientras no lo terminen, esto sigue cerrado.',
    nothingBefore: 'Nada',
    afterItem: (name: string) => `«${name}»`,
    view: {
      title: 'Como lo ve el alumno',
      screens: { COMPUTER: 'Computadora', PHONE: 'Celular' },
      phone: 'Vista en un celular',
      note: 'Es una muestra de lo que llevas escrito. No guarda ni envía nada.',
      close: 'Cerrar',
      noDate: 'Escribe cuándo empieza la clase para verla aquí.',
      noVideo: 'Pega la dirección del video para verlo aquí.',
      noQuestions: 'Agrega una pregunta para verla aquí.',
      random: (n: number) =>
        n === 1 ? 'Además, 1 pregunta al azar.' : `Además, ${String(n)} preguntas al azar.`,
      noTopic: 'Elige la categoría y el nivel para verlo aquí.',
      noFile: 'Sube un archivo para verlo aquí.',
      noLink: 'Escribe la dirección para verlo aquí.',
      pauses: (n: number) =>
        n === 1 ? 'El video se detiene 1 vez.' : `El video se detiene ${String(n)} veces.`,
      try: 'Probar',
      tryOne: (n: number) => `Probar la pregunta ${String(n)}`,
    },
  },
  practice: {
    topic: 'Categoría',
    choose: 'Elige una categoría',
    level: 'Nivel',
    chooseLevel: 'Elige un nivel',
    hint: 'Se da por terminada al responder una práctica de esa categoría en ese nivel. El alumno puede seguir con los niveles que vienen.',
    none: 'Todavía no hay preguntas publicadas para practicar. Créalas en el banco de este curso.',
  },
  certificate: 'El alumno ve aquí qué le falta y, al cumplirlo, su certificado.',
  slides: {
    all: 'Todas las láminas',
    one: (n: number) => `Lámina ${String(n)}`,
    withProblem: (n: number) => `Lámina ${String(n)}, con un problema`,
    of: (n: number, total: number) => `Lámina ${String(n)} de ${String(total)}`,
    add: 'Agregar una lámina',
    copy: 'Duplicar la lámina',
    remove: 'Quitar la lámina',
    earlier: 'Mover antes',
    later: 'Mover después',
    removed: (n: number) => `Se quitó la lámina ${String(n)}.`,
    undo: 'Recuperarla',
    text: 'Texto que la acompaña (opcional)',
    textHint: 'Va debajo de la lámina. En kinder se lee en voz alta.',
    previous: 'Lámina anterior',
    next: 'Lámina siguiente',
  },
  cover: {
    title: 'Imagen del curso',
    save: 'Guardar imagen',
  },
  people: {
    progress: (n: number) => `${String(n)} % de avance`,
    behind: 'Tiene un pago vencido',
    search: 'Buscar alumno por nombre, correo o código',
    noMatch: 'Ningún alumno coincide.',
    onlyStudent: 'Por ahora solo es alumno.',
    giveRole: 'Darle el rol de docente',
    giveRoleDetail: (name: string) =>
      `${name} solo es alumno. Con el rol de docente podrá dictar este curso y seguirá como alumno en los que estudia.`,
    giveRoleYes: 'Dar el rol y agregar',
    addOne: 'Agregar',
    paste: 'O pega una lista de correos o códigos, uno por línea',
    addList: 'Agregar la lista',
    added: (n: number) => (n === 1 ? 'Se agregó 1 alumno.' : `Se agregaron ${String(n)} alumnos.`),
    unknown: 'No encontramos a estos alumnos:',
    addGroup: 'Agregar sección',
    chooseGroup: 'Elige una sección',
    noGroups: 'No hay secciones. El administrador las crea en «Secciones».',
    removeGroupNote: 'Quitar la sección no saca a sus alumnos del curso.',
    waiting: 'Esperan un cupo',
    waitingHint:
      'Quien tiene la clave entra solo cuando se libera un cupo. A quien debe comprar el curso se le avisa.',
    since: (when: string) => `Espera desde el ${when}`,
    told: (when: string) => `Se le avisó el ${when} que hay un cupo`,
    unwait: (name: string) => `Quitar a ${name} de la lista de espera`,
  },
  settings: {
    searchTeacher: 'Buscar docente',
    noTeachers: 'Todavía no tiene docentes.',
    teachersFailed: 'No se guardó el cambio de docentes. Inténtalo otra vez.',
  },
  groups: {
    title: 'Secciones',
    detail:
      'Grupos de alumnos, como «4.º A 2027». Al agregar una sección a un curso entran todos sus alumnos.',
    create: 'Nueva sección',
    name: 'Nombre',
    empty: 'Todavía no hay secciones.',
    members: (n: number) => (n === 1 ? '1 alumno' : `${String(n)} alumnos`),
    courses: 'En los cursos:',
    noCourses: 'Todavía no está en ningún curso.',
    manage: 'Ver alumnos',
    rename: 'Cambiar nombre',
    delete: 'Quitar sección',
    deleteDetail: 'Sus alumnos siguen en los cursos donde ya estaban.',
    removeMember: (name: string) => `Sacar a ${name} de la sección`,
  },
  learn: {
    title: 'Mis cursos',
    empty: 'Todavía no estás en ningún curso.',
    doneOf: (done: number, of: number) =>
      of === 1 ? `${String(done)} de 1 actividad` : `${String(done)} de ${String(of)} actividades`,
    follows: (title: string) => `Sigue: ${title}`,
    keepOn: 'Continuar',
    begin: 'Empezar',
    lookAgain: 'Ver el curso',
    startsNote: (day: string) => `Empieza el ${plainDay(day)}. Ese día se abre su contenido.`,
    endedNote: (day: string) =>
      `Este curso terminó el ${plainDay(day)} y su contenido ya no se abre. Tus notas y tu certificado siguen aquí.`,
    overNote: (day: string | null) =>
      day === null
        ? 'Este curso ya terminó. Puedes seguir viendo su contenido, pero ya no recibe respuestas.'
        : `Este curso ya terminó. Puedes ver su contenido hasta el ${plainDay(day)}, pero ya no recibe respuestas.`,
    until: (day: string) => `Lo tienes hasta el ${plainDay(day)}.`,
    join: 'Entrar con una clave',
    others: 'Otros cursos que puedes tomar',
    enroll: 'Inscribirme',
    waits: 'Estás en su lista de espera.',
    joinDetail: 'Tu docente te da la clave del curso.',
    key: 'Clave',
    joinAction: 'Entrar al curso',
    waitDetail:
      'Puedes esperar un cupo: cuando alguien salga y sea tu turno, entras solo y te avisamos.',
    wait: 'Esperar un cupo',
    waiting: 'Esperas un cupo',
    place: (n: number) =>
      n === 1 ? 'Eres el siguiente en entrar.' : `Hay ${String(n - 1)} antes que tú.`,
    placeToBuy: (n: number) =>
      n === 1
        ? 'Te avisaremos cuando haya un cupo.'
        : `Hay ${String(n - 1)} antes que tú. Te avisaremos.`,
    leaveWait: 'Ya no esperar',
    progress: (n: number) => `${String(n)} % completado`,
    back: 'Volver al curso',
    backAll: 'Mis cursos',
    onHold:
      'Tienes una cuota vencida. Lo que falta de este curso se abre cuando se confirme tu pago. Tu avance está guardado.',
    onHoldShort: 'En espera por una cuota vencida',
    pay: 'Ver mis compras',
    pausedShort: 'En pausa por un pago mensual',
    paused:
      'Tu acceso a los cursos está en pausa: falta un pago mensual. Tu avance y tus notas se conservan, y vuelves a entrar apenas se confirme.',
    payments: 'Ver mis pagos',
    onTrialShort: 'Lo estás probando',
    onTrial: 'Estás probando este curso gratis. Al comprarlo se abre todo y tu avance se conserva.',
    buy: 'Comprar el curso',
    done: 'Terminado',
    isNew: 'Nuevo',
    tabs: {
      content: 'Contenido',
      practice: 'Practicar',
      mocks: 'Simulacros',
      marks: 'Mis notas',
      classes: 'Clases',
      mates: 'Compañeros',
      certificate: 'Certificado',
    },
    group: {
      next: 'Próximas clases',
      week: 'Horario de la semana',
      past: 'Clases que ya pasaron',
      at: (when: string, minutes: number) => `${when} · ${String(minutes)} minutos`,
      cancelled: 'Se canceló',
      locked: 'Todavía no se te abre',
      recorded: 'Tiene grabación',
      noRecording: 'Sin grabación',
      count: (n: number) => (n === 1 ? '1 alumno' : `${String(n)} alumnos`),
      teacher: 'Docente',
      me: 'Tú',
    },
    seeMocks: 'Ver simulacros',
    toPractice: 'Responde una práctica de este nivel para completarla.',
    practiced: 'Ya completaste esta práctica.',
    practice: 'Practicar',
    practiceAgain: 'Practicar otra vez',
    markDone: 'Marcar como terminado',
    steps: 'Pasos del curso',
    stepOf: (n: number, total: number) => `Paso ${String(n)} de ${String(total)}`,
    counted: (done: number, total: number) => `${String(done)} de ${String(total)}`,
    start: 'Empezar el curso',
    resume: (title: string) => `Continuar con «${title}»`,
    finish: (section: boolean) => (section ? 'Terminar el módulo' : 'Marcar como terminado'),
    doneAndGo: 'Terminar y seguir',
    previousStep: 'Anterior',
    nextStep: (title: string) => `Siguiente: ${title}`,
    toSection: (title: string) => `Pasar a «${title}»`,
    sectionDone: (title: string) => `Terminaste «${title}»`,
    comesNext: (title: string) => `Lo que sigue es «${title}».`,
    pending: (title: string) => `Te falta para terminar «${title}»`,
    nextLocked: (title: string, why: string) => `«${title}»: ${why}`,
    courseDone: (title: string) => `Terminaste el curso «${title}»`,
    courseDoneDetail: 'Si da certificado, lo encuentras en «Mis certificados».',
    certificates: 'Ver mis certificados',
    module: { OPEN: 'Abierto', DONE: 'Aprobado' },
    /** Lo que además pide el docente para abrir un módulo por pagar. */
    alsoAsks: ({ also }: Extract<Lock, { reason: 'MODULE' }>): string =>
      also ? ` ${conditionTexts.also(also)}` : '',
    self: {
      number: (n: number) => `Módulo ${String(n)}`,
      start: 'Empezar',
      resume: 'Continuar',
      again: 'Repasar',
      buy: 'Comprar',
      closed: 'Cerrado',
      content: 'Qué trae',
      progress: (title: string) => `Lo que llevas de ${title}`,
      earn: ({ item, percent }: { item: string; percent: number | null }, sells: boolean) =>
        `Se abre gratis al ${percent ? `aprobar «${item}» con ${String(percent)}\u00a0% o más` : `terminar «${item}»`}${sells ? ', o al comprar el curso' : ''}`,
    },
    locked: (lock: Lock): string => {
      if (lock.reason === 'AFTER') return `Primero termina «${lock.item}»`;
      if (lock.reason === 'CONDITIONS') return conditionTexts.opens(lock);
      if (lock.reason === 'TRIAL') return 'Se abre al comprar el curso';
      if (lock.reason === 'MODULE')
        return `${sale.learn[lock.company ? 'company' : 'mine'](lock)}${texts.learn.alsoAsks(lock)}`;
      if (lock.reason === 'PREVIOUS')
        return lock.percent
          ? `Se abre al aprobar «${lock.item}» con ${String(lock.percent)}\u00a0% o más`
          : `Primero termina «${lock.item}»`;
      if (lock.reason === 'PAYMENT') return 'Se abre cuando se confirme tu pago vencido';
      if (lock.reason === 'STARTS') return `Empieza el ${plainDay(lock.at)}`;
      if (lock.reason === 'ENDED') return `Terminó el ${plainDay(lock.at)}`;
      return lock.reason === 'OPENS' ? `Se abre el ${when(lock.at)}` : `Cerró el ${when(lock.at)}`;
    },
    download: 'Descargar',
    downloadOne: (name: string) => `Descargar ${name}`,
    zipAll: 'Descargar todo junto (.zip)',
    zipSome: (n: number) =>
      `Descargar ${n === 1 ? 'el elegido' : `los ${String(n)} elegidos`} (.zip)`,
    zipOne: (name: string) => `Elegir ${name} para descargar`,
    view: 'Ver',
    viewOne: (name: string) => `Ver ${name}`,
    taller: 'Verlo más grande',
    shorter: 'Verlo más chico',
    openLink: 'Abrir enlace',
    openWindow: 'Ver aquí',
    openApart: 'Abrir aparte',
    notSeen: '¿No se ve? Ábrelo aparte',
    wordImages: (n: number) =>
      n === 1
        ? 'Su imagen no se ve aquí: descarga el archivo para verla.'
        : `Sus ${String(n)} imágenes no se ven aquí: descarga el archivo para verlas.`,
    openHere: 'Ir al enlace',
    linkNote: 'Se abre en otra pestaña.',
    linkHere: 'Sales del curso: vuelve con el botón Atrás de tu navegador.',
    transcript: 'Leer la transcripción',
    chapters: (n: number) => `Índice: ${String(n)} capítulos`,
    print: 'Imprimir',
    toRead: 'Se completa al llegar al último capítulo.',
    previous: 'Capítulo anterior',
    next: 'Capítulo siguiente',
    pageOf: (n: number, total: number) => `Capítulo ${String(n)} de ${String(total)}`,
  },
  confirm: 'Sí, quitar',
};

export const size = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${String(Math.max(1, Math.round(bytes / 1024)))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
