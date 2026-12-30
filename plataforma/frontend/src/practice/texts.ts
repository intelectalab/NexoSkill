import type { State } from './api';

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

export const texts = {
  loading: 'Abriendo…',
  states: {
    NONE: 'Sin empezar',
    STARTED: 'En curso',
    REVIEW: 'Por repasar',
    MASTERED: 'Dominado',
  } satisfies Record<State, string>,
  level: (n: number) => `Nivel ${String(n)}`,
  mastered: (n: number, total: number) => `${String(n)} de ${String(total)} dominados`,
  parts: {
    topics: 'Practicar',
    errors: 'Cuaderno de errores',
    challenges: 'Retos',
    history: 'Últimas prácticas',
  },
  places: { mine: 'Mis temas', added: 'Temas que agregaste', other: 'Del banco general' },
  path: {
    title: 'Mi ruta',
    about: 'Toca un tema para seguir donde te quedaste.',
    here: 'Sigue aquí',
    go: (level: number) => `Practicar nivel ${String(level)}`,
    done: 'Dominaste todos los temas de tu ruta. Puedes repasar cualquiera o agregar otros.',
    empty: 'Tu ruta todavía está vacía.',
    emptyDetail:
      'Los temas de tus cursos aparecen solos cuando tus docentes publican preguntas. También puedes buscar un tema y practicarlo.',
    addMore: 'Buscar un tema',
    levels: (mastered: number, total: number) =>
      `${String(mastered)} de ${plural(total, 'nivel', 'niveles')}`,
  },
  course: {
    title: '¿Qué quieres practicar?',
    about: 'Elige un tema y toca un nivel. Son pocas preguntas: unos diez minutos.',
    source: 'De dónde salen',
    sources: { own: 'De este curso', general: 'Banco de preguntas' },
    legend: 'Qué dice cada nivel',
    sofar: (mastered: number, total: number) =>
      mastered === 0
        ? 'sin dominar'
        : `${String(mastered)} de ${plural(total, 'nivel', 'niveles')}`,
    start: 'Empezar',
    go: 'Continuar',
  },
  practice: {
    title: 'Practicar',
    all: 'Todos los temas',
    about: 'Dos aciertos seguidos a la primera dominan un nivel. Nada de esto cambia tus notas.',
    streak: ({ weeks, days }: { weeks: number; days: number }) =>
      weeks > 0
        ? `${plural(weeks, 'semana seguida', 'semanas seguidas')} practicando`
        : `Esta semana: ${plural(days, 'día', 'días')} de práctica`,
    today: (n: number) => `Hoy: ${plural(n, 'pregunta', 'preguntas')}`,
    errors: (n: number) => plural(n, 'error por repasar', 'errores por repasar'),
    noErrors: 'Nada por repasar',
    history: 'Ver tus últimas prácticas',
    empty: 'Todavía no hay temas para practicar. Aparecen cuando tus docentes publican preguntas.',
    search: 'Buscar tema',
    searchHint: 'Por ejemplo, «ecuaciones». No importan las tildes.',
    noResults: 'Ningún tema coincide.',
    noQuestions: 'sin preguntas',
    /** «12 preguntas · niveles 1 a 3» */
    has: (questions: number, levels: number[]) =>
      `${plural(questions, 'pregunta', 'preguntas')} · ${
        levels.length === 1
          ? `nivel ${String(levels[0])}`
          : `niveles ${levels.slice(0, -1).join(', ')} y ${String(levels.at(-1))}`
      }`,
    from: {
      course: (name: string) => `De tu curso ${name}`,
      general: 'Del banco general',
      added: 'Agregado por ti',
    },
    test: '¿Por dónde empiezo?',
    testOf: (topic: string) => `¿Por dónde empiezo?: ${topic}`,
    proposed: (level: number) => `Tu prueba propone empezar por el nivel ${String(level)}.`,
    add: 'Agregar a mi ruta',
    remove: 'Quitar de mi ruta',
    of: (action: string, topic: string) => `${action}: ${topic}`,
  },
  levelTest: {
    title: '¿Por dónde empiezo?',
    of: (topic: string) => `Tu nivel en ${topic}`,
    noMark: 'No es una nota y no cambia tu avance. Si no sabes una, responde lo que te parezca.',
    at: (n: number, total: number) => `Pregunta ${String(n)} de ${String(total)}`,
    answered: 'Preguntas respondidas',
    start: (level: number) => `Empieza por el nivel ${String(level)}`,
    right: (n: number, total: number) => `Acertaste ${String(n)} de ${String(total)}.`,
    closed: 'Este tema ya no está abierto para practicar',
  },
  session: {
    back: 'Volver a Practicar',
    toPath: 'Volver a mi ruta',
    topics: 'Ver los temas',
    drill: 'Errores por repasar',
    idea: 'Ver la idea',
    ideaAndExample: 'Ver la idea y un ejemplo',
    example: 'Ejemplo',
    counted: {
      WRONG: 'La guardamos en tus errores por repasar.',
      HELPED: 'Con la pista también se aprende. Para dominar el nivel, acierta a la primera.',
    },
    mastered: 'Nivel dominado',
    done: 'Terminaste',
    minutes: (n: number) => `unos ${plural(n, 'minuto', 'minutos')}`,
    drillStart: (n: number) => `Hoy: ${plural(n, 'error por repasar', 'errores por repasar')}`,
    mixed: 'Algunas son de temas que ya practicaste: recordarlos ayuda a no olvidarlos.',
    leave: 'Puedes salir cuando quieras. Lo que respondiste queda guardado.',
    from: (topic: string) => `Repaso: ${topic}`,
    easier: 'Practicar algo más directo',
    summary: {
      mastered: 'Dominaste',
      review: 'Volverás a ver',
      topic: (topic: string, level: number) => `${topic}, nivel ${String(level)}`,
      tomorrow: 'mañana',
      on: (topic: string, day: string) => `${topic}: ${day}`,
    },
    stars: (n: number) => plural(n, 'estrella', 'estrellas'),
    end: 'Terminar',
    right: (n: number, total: number) => `${String(n)} de ${String(total)} correctas`,
    level: (level: number, state: State) =>
      ({
        MASTERED: `Dominas el nivel ${String(level)}.`,
        REVIEW: `El nivel ${String(level)} queda por repasar. Con dos aciertos seguidos a la primera lo dominas.`,
        STARTED: `Vas avanzando en el nivel ${String(level)}. Con dos aciertos seguidos a la primera lo dominas.`,
        NONE: '',
      })[state],
    again: 'Practicar otra vez',
    harder: (level: number) => `Subir al nivel ${String(level)}`,
    review: 'Revisar mis respuestas',
    path: 'Ver mi ruta',
    errors: 'Ver mis errores',
  },
  history: {
    title: 'Tus últimas prácticas',
    empty: 'Todavía no practicaste. Aquí verás cómo te fue en las últimas 20.',
    unfinished: 'a medias',
    again: 'Otra vez',
    resume: 'Seguir',
  },
  errors: {
    title: 'Cuaderno de errores',
    about: 'Cada pregunta sale de aquí con dos aciertos seguidos a la primera.',
    start: (n: number) => `Repasar ${plural(n, 'pregunta', 'preguntas')}`,
    empty: 'No tienes errores por repasar. Aquí llegan las preguntas que falles al practicar.',
    times: (n: number) => `Fallada ${plural(n, 'vez', 'veces')}`,
    left: (streak: number) => (streak === 0 ? 'Faltan 2 aciertos seguidos' : 'Falta 1 acierto'),
    back: 'Volver a mis errores',
    last: 'Lo que respondiste la última vez',
  },
};
