import type { Drawing, MyChallenge, Rule } from './api';

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;
const shown = (percent: number) => `${String(Math.floor(percent))}\u00a0%`;

export const texts = {
  ranking: {
    title: (days: number) => `Tu lugar en el curso, últimos ${String(days)} días`,
    empty: 'Aparece cuando tú y al menos cuatro personas más sumen puntos.',
    place: (n: number) => `${String(n)}.º`,
    me: 'Tú',
  },
  title: 'Retos e insignias',
  tabs: { challenges: 'Retos', badges: 'Insignias' },
  points: (n: number) => plural(n, 'punto', 'puntos'),
  about:
    'Sumas 10 puntos por cada nivel que dominas, 5 por cada error que corriges y el premio de cada reto. Muestran tu avance: no se compran ni se canjean.',
  level: (n: number) => `Nivel ${String(n)}`,
  facts: (questions: number, goal: number, minutes: number | null) =>
    [
      plural(questions, 'pregunta', 'preguntas'),
      `ganas con ${shown(goal)}`,
      minutes === null ? 'sin límite de tiempo' : plural(minutes, 'minuto', 'minutos'),
    ].join(' · '),
  prize: (points: number, badge: string) =>
    points === 0
      ? `Premio: «${badge}»`
      : `Premio: «${badge}» y ${plural(points, 'punto', 'puntos')}`,
  challenges: {
    empty: 'Todavía no hay retos. Aparecen aquí cuando tus docentes los publican.',
    states: {
      NEW: null,
      OPEN: 'A medias',
      TRIED: 'Sin ganar todavía',
      WON: 'Ganado',
    } satisfies Record<MyChallenge['state'], string | null>,
    actions: {
      NEW: 'Empezar',
      OPEN: 'Seguir',
      TRIED: 'Intentar otra vez',
      WON: 'Jugar de nuevo',
    } satisfies Record<MyChallenge['state'], string>,
    best: (percent: number) => `Tu mejor resultado: ${shown(percent)}`,
  },
  run: {
    back: 'Volver a los retos',
    loading: 'Abriendo…',
    about: (goal: number) => `Una sola oportunidad por pregunta. Ganas con ${shown(goal)}.`,
    left: 'Tiempo que te queda',
    oneMinute: 'Te queda 1 minuto.',
    finish: 'Terminar ahora',
    finishTitle: '¿Terminar el reto?',
    finishDetail: (n: number) =>
      n === 1
        ? 'Te falta 1 pregunta. Contará como fallada.'
        : `Te faltan ${String(n)} preguntas. Contarán como falladas.`,
    stay: 'Seguir jugando',
    won: '¡Reto ganado!',
    lost: 'Esta vez no alcanzó',
    timeUp: 'Se acabó el tiempo. Vale lo que respondiste antes.',
    right: (n: number, total: number) => `${String(n)} de ${String(total)} correctas`,
    needed: (goal: number) =>
      `Necesitas ${shown(goal)} para ganar. Cada intento trae otras preguntas.`,
    earned: (points: number) =>
      points === 0
        ? 'La insignia ya es tuya.'
        : `La insignia ya es tuya, con ${plural(points, 'punto', 'puntos')} más.`,
    already: 'Cumpliste la meta. El premio de cada reto se entrega una sola vez.',
    again: 'Intentar otra vez',
    review: 'Revisar mis respuestas',
  },
  badges: {
    empty: 'Todavía no hay insignias para ganar.',
    earned: (day: string) => `Ganada el ${day}`,
    progress: (value: number, goal: number, rule: Rule) =>
      rule === 'GRADE'
        ? value === 0
          ? 'Sin nota todavía'
          : `Tu mejor nota: ${shown(value)}`
        : `${String(value)} de ${String(goal)}`,
  },
  rules: {
    LEVELS: (n: number) => `Domina ${plural(n, 'nivel', 'niveles')} al practicar`,
    GRADE: (n: number) => `Saca ${shown(n)} o más en un cuestionario`,
    TASKS: (n: number) => `Entrega ${plural(n, 'tarea', 'tareas')}`,
    FORUM: (n: number) => `Participa ${plural(n, 'vez', 'veces')} en los foros`,
    COURSES: (n: number) => (n === 1 ? 'Termina un curso' : `Termina ${String(n)} cursos`),
  } satisfies Record<Rule, (n: number) => string>,
  finishThis: 'Termina el curso',
  drawings: {
    medal: 'Medalla',
    star: 'Estrella',
    trophy: 'Trofeo',
    rocket: 'Cohete',
    book: 'Libro',
    brain: 'Cerebro',
    flame: 'Fuego',
    crown: 'Corona',
    leaf: 'Hoja',
    heart: 'Corazón',
    puzzle: 'Rompecabezas',
    target: 'Diana',
    flask: 'Matraz',
    globe: 'Mundo',
    music: 'Música',
    pencil: 'Lápiz',
  } satisfies Record<Drawing, string>,
  manage: {
    aboutChallenges:
      'Un reto junta preguntas del banco, con una meta y un premio. Cada intento trae otras al azar y el premio se gana una sola vez.',
    aboutBadges:
      'Se entregan solas cuando alguien cumple la condición, también a quien ya la cumplía.',
    createChallenge: 'Crear reto',
    createBadge: 'Crear insignia',
    noChallenges: 'Todavía no hay retos.',
    noBadges: 'Todavía no hay insignias.',
    noTopics:
      'Para crear un reto hace falta una categoría con preguntas publicadas que se corrijan solas. Agrégalas en el banco de preguntas.',
    draft: 'Borrador',
    paused: 'En pausa',
    few: 'Faltan preguntas',
    fewDetail: 'Los alumnos no lo ven hasta que haya más preguntas de ese nivel en el banco.',
    won: (n: number) =>
      n === 0
        ? 'Nadie ganó todavía'
        : `${n === 1 ? 'Ganó' : 'Ganaron'} ${plural(n, 'alumno', 'alumnos')}`,
    everywhere: 'Toda la institución',
    edit: 'Editar',
    publish: 'Publicar',
    hide: 'Ocultar',
    remove: 'Quitar',
    of: (name: string) => `: ${name}`,
    removeChallenge: (name: string) => `¿Quitar el reto «${name}»?`,
    removeBadge: (name: string) => `¿Quitar la insignia «${name}»?`,
    removeDetail: 'Ya nadie más podrá ganar. Quien ya ganó conserva su insignia y sus puntos.',
  },
  form: {
    name: 'Nombre',
    description: 'Descripción (opcional)',
    topics: 'Categorías, hasta 4',
    search: 'Buscar categoría',
    noResults: 'Ninguna categoría coincide.',
    level: 'Nivel',
    questions: 'Preguntas',
    questionsHint: 'De 3 a 20.',
    goal: 'Meta, en porcentaje',
    minutes: 'Minutos (opcional)',
    minutesHint: 'Vacío: sin límite.',
    points: 'Puntos del premio',
    available: (n: number) =>
      n === 1
        ? 'Hay 1 pregunta para elegir al azar.'
        : `Hay ${String(n)} preguntas para elegir al azar.`,
    short: (n: number, wanted: number) =>
      `Hay ${plural(n, 'pregunta', 'preguntas')} de ese nivel y el reto pide ${String(wanted)}. Puedes guardarlo, pero no publicarlo.`,
    badge: 'La insignia del premio',
    badgeName: 'Nombre de la insignia (opcional)',
    badgeNameHint: 'Vacío: lleva el nombre del reto.',
    drawing: 'Dibujo',
    color: 'Color',
    colorOf: (n: number) => `Color ${String(n)}`,
    rule: 'Se gana por',
    rules: {
      LEVELS: 'Niveles dominados al practicar',
      GRADE: 'La mejor nota en un cuestionario',
      TASKS: 'Tareas entregadas',
      FORUM: 'Participaciones en foros',
      COURSES: 'Cursos terminados',
    } satisfies Record<Rule, string>,
    amount: 'Cuántos',
    grade: 'Nota mínima, en porcentaje',
    where: 'Dónde cuenta',
    active: 'Activa: se entrega desde ahora',
    save: 'Guardar',
    cancel: 'Cancelar',
  },
};
