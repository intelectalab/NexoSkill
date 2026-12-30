import { ended } from '../dates';
import type { AnswersWhen, AreaLevel, AreaResult, MockState } from './api';

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;
/** Hasta dos decimales, sin ceros de más. */
export const score = (n: number) => String(Math.round(n * 100) / 100);
const questions = (n: number) => plural(n, 'pregunta', 'preguntas');
const students = (n: number) => plural(n, 'alumno', 'alumnos');

export const texts = {
  title: 'Simulacros',
  back: 'Volver a los simulacros',
  practice: 'Práctica',
  unmarked: 'Es práctica: no cuenta para tu nota.',
  unmarkedLong: 'Un simulacro no cuenta para tu nota.',
  columns: ['Simulacro', 'Preguntas', 'Tiempo', 'Tu mejor puntaje', 'Acción'],
  minutes: (n: number) => `${String(n)} min`,
  more: 'Cómo es',
  moreYours: 'Cómo es y tus resultados',
  most: (max: number) => `Máximo ${score(max)} puntos.`,
  empty: 'Todavía no hay simulacros. Aparecen aquí cuando tus docentes los publican.',
  facts: (n: number, minutes: number, max: number) =>
    `${questions(n)} · ${plural(minutes, 'minuto', 'minutos')} · máximo ${score(max)} puntos`,
  area: (name: string, n: number) => `${name}: ${String(n)}`,
  penalty: (n: number) =>
    n === 0
      ? 'Los errores no restan.'
      : `Cada error resta ${score(n)}. En blanco no suma ni resta.`,
  pass: (n: number) => `Puntaje mínimo: ${score(n)}.`,
  opens: (at: string) => ended(`Empieza el ${at}`),
  closes: (at: string) => ended(`Cierra el ${at}`),
  left: (left: number | null, max: number | null) =>
    max === null || left === null
      ? 'Puedes rendirlo las veces que quieras.'
      : max === 1
        ? 'Un solo intento.'
        : `${left === 1 ? 'Te queda' : 'Te quedan'} ${String(left)} de ${String(max)} intentos.`,
  states: {
    RUNNING: 'En curso: el tiempo sigue corriendo',
    OPEN: null,
    SOON: 'Todavía no empieza',
    CLOSED: 'Ya cerró',
    USED: 'Ya usaste tus intentos',
    GONE: 'Ya no está disponible',
  } satisfies Record<MockState, string | null>,
  start: 'Empezar',
  again: 'Volver a dar',
  keepGoing: 'Seguir',
  ask: '¿Empezar ahora?',
  askDetail: (minutes: number) =>
    `Tienes ${plural(minutes, 'minuto', 'minutos')}. El tiempo corre aunque cierres la página. No cuenta para tu nota.`,
  notNow: 'Todavía no',
  yours: 'Tus resultados',
  attempt: (n: number) => `Intento ${String(n)}`,
  of: (points: number, max: number) => `${score(points)} de ${score(max)}`,
  correcting: 'Se está corrigiendo',
  see: 'Ver',
  seeOne: (title: string, n: number) => `Ver el intento ${String(n)} de ${title}`,
  progress: 'Cómo vas mejorando',
  percent: (n: number) => `${String(Math.round(Math.max(0, n)))}\u00a0%`,
  run: {
    confirm: '¿Entregar el simulacro?',
    missing: (n: number) =>
      n === 1
        ? 'Dejas 1 pregunta en blanco: no suma ni resta.'
        : `Dejas ${String(n)} preguntas en blanco: no suman ni restan.`,
  },
  result: {
    of: (max: number) => `de ${score(max)} puntos`,
    passed: 'Superaste el puntaje mínimo.',
    short: (n: number) => `Te faltaron ${score(n)} puntos para el mínimo.`,
    rank: (place: number, of: number) => `Puesto ${String(place)} de ${String(of)}`,
    rankAbout: 'Cuenta tu mejor intento. Nadie más ve tu puesto.',
    minutes: (n: number) => `Lo hiciste en ${plural(n, 'minuto', 'minutos')}.`,
    byTime: 'Se entregó al acabarse el tiempo.',
    areas: 'Por área',
    detail: (a: AreaResult) =>
      [
        `${String(a.right)} bien`,
        a.partial > 0 && `${String(a.partial)} en parte`,
        `${String(a.wrong)} mal`,
        `${String(a.blank)} en blanco`,
      ]
        .filter(Boolean)
        .join(', '),
    first: 'Empieza por aquí',
    firstDetail: (n: number) => `Es donde más puntos puedes ganar: te faltan ${score(n)}.`,
    practice: 'Ir a practicar',
    answers: 'Tus respuestas',
    hidden: {
      END: 'Verás las respuestas cuando entregues el intento que tienes abierto.',
      CLOSE: 'Verás las respuestas correctas cuando cierre el simulacro.',
      NEVER: 'Tu docente decidió no mostrar las respuestas de este simulacro.',
    } satisfies Record<AnswersWhen, string>,
  },

  manage: {
    title: 'Simulacros de este curso',
    about: 'Exámenes de práctica con el tiempo y el puntaje de uno real. No cambian ninguna nota.',
    create: 'Crear simulacro',
    empty: 'Todavía no hay simulacros. Empieza con una plantilla: toma un minuto.',
    noTopics: 'Primero crea y publica preguntas en el banco: un simulacro las elige de ahí.',
    draft: 'Borrador',
    soon: 'Programado',
    closed: 'Cerrado',
    taken: (n: number) =>
      n === 0
        ? 'Nadie lo rindió todavía'
        : n === 1
          ? 'Lo empezó 1 alumno'
          : `Lo empezaron ${students(n)}`,
    publish: 'Publicar',
    hide: 'Ocultar',
    edit: 'Editar',
    results: 'Resultados',
    sample: 'Ver un ejemplo',
    duplicate: 'Duplicar',
    remove: 'Quitar',
    of: (title: string) => ` «${title}»`,
    removeTitle: (title: string) => `¿Quitar «${title}»?`,
    removeDetail: 'Ya nadie podrá rendirlo. Quien lo rindió conserva su resultado.',
    sampleAbout: 'Cada alumno recibe otras, salvo las que elegiste una por una.',
    sampleShort: 'Todavía no hay preguntas para mostrar. Revisa las categorías de sus áreas.',
  },
  start_with: 'Empieza con una plantilla',
  templates: {
    ADMISSION: [
      'Examen de admisión',
      'Varias áreas, un solo intento y los errores restan. Con fecha.',
    ],
    QUICK: ['Simulacro rápido', '10 preguntas en 15 minutos, las veces que quieran.'],
    AREA: ['De una sola área', '15 preguntas para reforzar un curso.'],
    CERTIFICATE: ['Examen de certificación', 'Puntaje mínimo para aprobar y dos intentos.'],
    BLANK: ['En blanco', 'Lo armas desde cero.'],
  },
  names: {
    ADMISSION: 'Simulacro de admisión',
    QUICK: 'Simulacro rápido',
    AREA: 'Simulacro por área',
    CERTIFICATE: 'Simulacro de certificación',
    BLANK: '',
  },
  form: {
    locked: 'Ya lo rindió alguien: sus áreas y su puntaje no cambian. Duplícalo para hacer otro.',
    name: 'Nombre',
    nameHint: 'Así lo verán tus alumnos.',
    instructions: 'Indicaciones (opcional)',
    areas: 'Áreas',
    areasAbout: 'Cada alumno recibe preguntas distintas, de las categorías y el nivel que elijas.',
    area: (n: number) => `Área ${String(n)}`,
    areaName: 'Nombre del área',
    source: 'Sus preguntas',
    sources: { RANDOM: 'Al azar, de estas categorías', PICKED: 'Elegidas una por una' },
    topics: 'De qué categorías salen',
    search: 'Buscar una categoría',
    noResults: 'Ninguna categoría tiene ese nombre.',
    chosen: (n: number) =>
      n === 0 ? 'Ninguna categoría elegida' : plural(n, 'categoría elegida', 'categorías elegidas'),
    level: 'Nivel',
    levels: {
      ANY: 'De todo un poco',
      BASIC: 'Básico (1 y 2)',
      MIDDLE: 'Intermedio (2 y 3)',
      HIGH: 'Avanzado (4 y 5)',
    } satisfies Record<AreaLevel, string>,
    count: 'Cuántas preguntas',
    points: 'Puntos por acierto',
    available: (n: number) => (n === 1 ? 'Hay 1 para elegir.' : `Hay ${String(n)} para elegir.`),
    short: (has: number, wants: number) =>
      `Solo hay ${String(has)} y pides ${String(wants)}. Agrega categorías o cambia el nivel.`,
    pick: 'Preguntas elegidas',
    add: 'Agregar área',
    drop: (name: string) => `Quitar ${name || 'esta área'}`,
    newArea: 'Área nueva',
    scoring: 'Puntaje',
    penalty: 'Cada error resta',
    penaltyHint: 'Cero para no restar. En blanco nunca resta.',
    pass: 'Puntaje mínimo (opcional)',
    passHint: 'Para saber quién aprobaría o ingresaría.',
    time: 'Tiempo e intentos',
    dates: 'Cuándo se puede dar',
    minutes: 'Minutos',
    attempts: 'Intentos',
    unlimited: 'Los que quieran',
    opens: 'Empieza (opcional)',
    closes: 'Cierra (opcional)',
    see: 'Qué ven al terminar',
    answers: 'Las respuestas correctas',
    when: {
      END: 'Al entregar',
      CLOSE: 'Cuando cierre',
      NEVER: 'Nunca',
    } satisfies Record<AnswersWhen, string>,
    rank: 'Mostrar a cada alumno su puesto. Solo el suyo, nunca los nombres ni puntajes de otros.',
    publish: 'Publicar',
    saveDraft: 'Guardar borrador',
    save: 'Guardar cambios',
    cancel: 'Cancelar',
    summary: 'Así quedará',
    each: (n: number) => `${score(n)} minutos por pregunta`,
    max: (n: number) => `Puntaje máximo: ${score(n)}`,
    warnings: {
      fast: (seconds: number) => `Son ${String(seconds)} segundos por pregunta: es muy poco.`,
      harsh: 'En un área, un error resta más de lo que suma un acierto.',
      early:
        'Quien termine primero verá las respuestas mientras otros siguen. Conviene mostrarlas cuando cierre.',
      repeat:
        'Con preguntas elegidas y más de un intento, verán las respuestas antes de repetirlo.',
    },
  },
  results: {
    empty: 'Nadie lo entregó todavía.',
    about: 'Vale el mejor intento de cada alumno.',
    export: 'Descargar para Excel',
    file: 'simulacro.csv',
    took: 'Lo rindieron',
    average: 'Promedio',
    highest: 'Más alto',
    lowest: 'Más bajo',
    passed: 'Superan el mínimo',
    byArea: 'Aciertos por área',
    hardest: 'La que más fallan',
    hardestDetail: (wrong: number, seen: number) =>
      `La fallaron o dejaron en blanco ${String(wrong)} de ${String(seen)} veces.`,
    table: 'Resultado de cada alumno',
    place: 'Puesto',
    student: 'Alumno',
    score: 'Puntaje',
    minutes: 'Minutos',
    yes: 'Supera el mínimo',
    no: 'No llega',
    right: (n: number, total: number) => `${String(n)} de ${String(total)}`,
    rightIn: (area: string) => `${area} (aciertos)`,
  },
};
