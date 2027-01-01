const many = (n: number, one: string, more: string) => `${String(n)} ${n === 1 ? one : more}`;

export const texts = {
  name: 'Partida en vivo',
  loading: 'Abriendo la partida…',
  offline: 'Se cortó la conexión. Volviendo a entrar…',
  back: 'Volver al curso',
  question: (n: number, total: number) => `Pregunta ${String(n)} de ${String(total)}`,
  ready: '¡Prepárense!',
  left: (n: number) => (n === 1 ? 'Queda 1 segundo' : `Quedan ${String(n)} segundos`),
  points: (n: number) => many(n, 'punto', 'puntos'),
  top: 'Van primeros',
  nobody: 'Todavía nadie suma puntos.',
  podium: 'Podio',
  place: (n: number) => `${String(n)}.º puesto`,
  you: 'Tú',
  gone: 'Esta pregunta ya no está. Pasa a la siguiente.',
  start: {
    detail: 'Todo el curso responde la misma pregunta a la vez. No pone nota.',
    from: 'Preguntas de',
    quizzes: 'Cuestionarios',
    topics: 'Categorías del banco',
    find: 'Buscar',
    nothing: 'No hay nada con ese nombre.',
    here: 'Escribirlas aquí',
    option: (name: string, n: number) => `${name} (${many(n, 'pregunta', 'preguntas')})`,
    write: {
      fold: '¿Ya las tienes escritas? Pégalas aquí',
      label: 'Tus preguntas ya escritas',
      hint: 'Deja una línea vacía entre una y otra. La correcta va con un asterisco (*). Para verdadero o falso, escribe Verdadero o Falso debajo.',
      example:
        '¿Cuál es la capital del Perú?\n* Lima\n- Cusco\n\nEl sol es una estrella.\nVerdadero',
      ready: (n: number) => (n === 1 ? 'Entra 1 pregunta.' : `Entran ${String(n)} preguntas.`),
      wrong: 'Estas no entran todavía:',
      line: (n: number) => `Línea ${String(n)}`,
      kept: 'Quedan guardadas como borrador en el banco del curso.',
    },
    /** El formulario para escribirlas. */
    cards: {
      question: (n: number) => `Pregunta ${String(n)}`,
      remove: (n: number) => `Quitar la pregunta ${String(n)}`,
      kind: 'Tipo de pregunta',
      kinds: { single: 'Una correcta', multi: 'Varias correctas', tf: 'Verdadero o falso' },
      stem: 'Escribe la pregunta',
      statement: 'Escribe la frase',
      which: '¿Es verdadera o falsa?',
      markOne: 'Marca el círculo de la correcta.',
      markMany: 'Marca la casilla de cada correcta.',
      option: (letter: string) => `Opción ${letter}`,
      right: (letter: string) => `La opción ${letter} es correcta`,
      addOption: '+ Agregar opción',
      another: '+ Agregar otra pregunta',
      noStem: 'Falta escribir la pregunta.',
      noOptions: 'Faltan al menos dos opciones.',
      noRight: 'Falta marcar la correcta.',
      noRights: 'Falta marcar las correctas.',
      noValue: 'Falta marcar si es verdadero o falso.',
    },
    count: 'Cuántas preguntas',
    seconds: 'Tiempo por pregunta',
    style: 'Cómo se ve en la pantalla',
    each: (n: number) => (n === 60 ? '1 minuto' : `${String(n)} segundos`),
    /** Qué tipos entran, y qué pasa con las del cuestionario. */
    kinds: 'Entran las de opción única, varias respuestas y verdadero o falso.',
    some: (n: number, all: number) =>
      n === all
        ? `Entran ${many(n, 'pregunta', 'preguntas')}.`
        : `Entran ${String(n)} de ${String(all)} preguntas.`,
    shows: 'Al cerrar cada pregunta, los alumnos ven su respuesta correcta.',
    none: 'Todavía no hay preguntas para jugar. Crea algunas de opción única, varias respuestas o verdadero o falso.',
    open: 'Abrir la partida',
    pick: 'Elige de dónde salen las preguntas o escríbelas.',
    going: 'Ya abiertas',
    resume: 'Volver',
    cancel: 'Cancelar',
  },
  host: {
    enter: 'Entra con este código',
    how: 'En «Mis cursos», toca «Partida en vivo». También puedes entrar desde tu curso.',
    joined: (n: number) =>
      n === 0 ? 'Todavía no entra nadie' : many(n, 'alumno adentro', 'alumnos adentro'),
    begin: 'Empezar',
    empty: 'Espera a que entre alguien.',
    answered: (n: number, all: number) => `Respondieron ${String(n)} de ${String(all)}`,
    close: 'Cerrar ahora',
    next: 'Siguiente pregunta',
    last: 'Ver el podio',
    end: 'Terminar',
    endTitle: '¿Terminar la partida?',
    endDetail: 'Se pasa directo al podio con los puntos de ahora.',
    keep: 'Seguir jugando',
    project: 'Abrir para proyectar',
    chose: (n: number) => (n === 1 ? '1 la eligió' : `${String(n)} la eligieron`),
    right: 'Correcta',
  },
  play: {
    inside: '¡Ya estás adentro!',
    wait: 'Tu docente empieza en un momento.',
    others: (n: number) => (n <= 1 ? 'Eres la primera persona en entrar.' : `Ya son ${String(n)}.`),
    send: 'Enviar',
    sent: 'Respuesta enviada',
    sentDetail: 'Espera a que cierre la pregunta.',
    late: 'Se acabó el tiempo',
    lateDetail: 'No llegaste a responder esta.',
    won: (n: number) => `+${String(n)} puntos`,
    total: (n: number) => `Llevas ${many(n, 'punto', 'puntos')}`,
    over: 'Terminó la partida',
    final: (n: number) => `Hiciste ${many(n, 'punto', 'puntos')}`,
    many: 'Puede haber varias correctas.',
  },
  item: {
    open: 'Abrir la partida',
    resume: 'Volver a la partida',
    enter: 'Entrar a la partida',
    wait: 'Tu docente todavía no abre la partida. Deja esta página abierta: el botón aparece solo.',
    closed: 'Esta actividad ya cerró.',
    done: 'Ya participaste. Está hecha.',
    people: 'Quién participó',
    peopleNote: 'Si alguien faltó a clase, márcasela como hecha para que pueda seguir.',
    nobody: 'Todavía no hay alumnos en el curso.',
    states: {
      PLAYED: 'Jugó',
      MARKED: 'Marcada por el docente',
      MISSING: 'Falta',
      PLAYING: 'Está jugando',
      LEFT: 'Entró y no respondió',
    },
    mark: 'Marcar como hecha',
  },
  /** Al crear la actividad. */
  setup: {
    how: 'Cómo se juega',
    modes: {
      CLASS: {
        name: 'En clase',
        detail: 'Tú la abres y todos responden a la vez. Las preguntas las eliges ese día.',
      },
      SCHEDULED: {
        name: 'Programada',
        detail:
          'Se abre y se cierra en las fechas que pongas. Cada alumno la juega solo, cuando puede.',
      },
    },
    chosen: (n: number) => `Preguntas elegidas (${String(n)})`,
    takeOut: (name: string) => `Quitar: ${name}`,
    more: 'Agregar más preguntas',
    adds: (n: number, kept: number) =>
      kept === 0
        ? n === 1
          ? 'Entra 1 pregunta.'
          : `Entran ${String(n)} preguntas.`
        : `Se suman hasta ${String(n)}. En total, ${String(kept + n)}.`,
    note: 'Cada alumno la juega una sola vez y recibe las preguntas en otro orden. Al responder sabe si acertó. Las respuestas correctas se ven después de la fecha de cierre: sin esa fecha, no se muestran. No pone nota.',
  },
  /** La programada, para quien la juega. */
  run: {
    facts: (n: number, each: string) => `${many(n, 'pregunta', 'preguntas')}, ${each} cada una.`,
    until: (at: string) => `Puedes empezar hasta el ${at}.`,
    rules:
      'Se juega una sola vez. Suma más quien acierta más rápido. Si te vas más de 10 minutos, tu partida termina con los puntos que lleves.',
    start: 'Empezar',
    ready: '¡Prepárate!',
    missed: 'Esta partida ya cerró.',
    over: 'Terminaste la partida',
    hits: (n: number, of: number) => `Acertaste ${String(n)} de ${String(of)}`,
    played: (n: number) =>
      n === 0
        ? 'Todavía nadie la termina.'
        : `${n === 1 ? 'Ya la terminó 1 alumno' : `Ya la terminaron ${String(n)} alumnos`}. Cambia a medida que juegan.`,
    streak: (n: number) => `${String(n)} seguidas`,
    states: { CORRECT: '¡Correcto!', PARTIAL: 'Acertaste una parte', WRONG: 'No era esa' },
    later: 'Las respuestas correctas se ven aquí cuando la partida cierra y nadie sigue jugando.',
    never:
      'Tus compañeros todavía pueden jugarla: por eso no se muestran las respuestas correctas.',
    answers: 'Las respuestas correctas',
    score: (points: number, hits: number, of: number) =>
      `${many(points, 'punto', 'puntos')} · ${String(hits)} de ${String(of)} correctas`,
  },
  code: {
    title: 'Partida en vivo',
    label: 'Código de la partida',
    hint: 'Los 6 números que muestra tu docente.',
    enter: 'Entrar',
    cancel: 'Cancelar',
    now: 'Hay una partida en vivo',
  },
};
