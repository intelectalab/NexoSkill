import { ended } from '../dates';
import type { ExamEvent, QuizSettings } from './api';

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;
const seconds = (n: number) => plural(n, 'segundo', 'segundos');
const minutes = (n: number) => plural(n, 'minuto', 'minutos');

/** «110 min» se entiende mejor como «1 h 50 min». */
export const lasting = (n: number) =>
  n < 60 ? minutes(n) : `${String(Math.floor(n / 60))} h${n % 60 ? ` ${String(n % 60)} min` : ''}`;

export const examTexts = {
  form: {
    presets: 'Más reglas ya listas',
    presetsHint: 'Llena las opciones de abajo. Después cambias lo que quieras.',
    presetNames: {
      free: 'Práctica libre',
      graded: 'Práctica calificada',
      final: 'Examen parcial o final',
      admission: 'Simulacro de admisión',
    },
    places: { campus: 'Se rinde en la institución', home: 'Se rinde en casa' },
    picks: 'Preguntas al azar',
    picksHint:
      'Cada alumno recibe las suyas, sacadas del banco al empezar. No se repiten las que elegiste arriba.',
    addPick: 'Agregar preguntas al azar',
    topic: 'De la categoría',
    noTopic: 'Elige una categoría',
    subs: 'También de las que tiene dentro',
    pickSum: (n: number, name: string, points: number, all: number) =>
      n > all
        ? `En «${name}» hay ${String(all)}: pides más de las que hay.`
        : `${n === 1 ? '1 pregunta' : `${String(n)} preguntas`} de «${name}», ${String(points)} ${points === 1 ? 'punto' : 'puntos'}.`,
    stray: (n: number) =>
      n === 1
        ? 'Elegiste 1 juego. Dice al momento si acertó, y este cuestionario se corrige al entregar.'
        : `Elegiste ${String(n)} juegos. Dicen al momento si acertó, y este cuestionario se corrige al entregar.`,
    dropStray: 'Quitarlos',
    ofCourse: 'De este curso',
    general: 'Del banco general',
    gone: 'Esa categoría no tiene preguntas que sirvan aquí. Elige otra.',
    noTopics: 'Todavía no hay preguntas publicadas en el banco.',
    level: 'Nivel',
    anyLevel: (n: number) => `Cualquiera (hay ${String(n)})`,
    levelOf: (level: number, n: number) => `Nivel ${String(level)} (hay ${String(n)})`,
    count: 'Cuántas',
    countHint: 'Las que le tocan a cada alumno.',
    each: 'Puntos de cada una',
    eachHint: 'Todas las de aquí valen igual.',
    mode: 'Cómo lo rinde el alumno',
    modes: {
      BACK: 'Una por una, puede volver',
      ALL: 'Todas en una página',
      FORWARD: 'Una por una, sin volver',
    },
    modeOther: 'Personalizado',
    modeHints: {
      BACK: 'Para un examen normal: revisa todo antes de entregar.',
      ALL: 'Para una práctica corta: baja y responde.',
      FORWARD: 'Para un simulacro como el examen real: lo que pasó, pasó.',
      OTHER: 'Con lo que elegiste en «Preguntas por página» y en «Más opciones».',
    },
    perPage: 'Preguntas por página',
    perPageHint: 'Con 0 van todas juntas.',
    seconds: 'Segundos para cada pregunta (opcional)',
    secondsHint: 'Al acabarse pasa sola a la siguiente. Vacío: sin límite por pregunta.',
    sequential: 'No puede volver a una página que ya pasó',
    sequentialHint:
      'Lo que dejó en blanco se queda así. Sin marcar, revisa todo antes de entregar.',
    behaviour: 'Cuándo sabe si acertó',
    behaviourHint: 'Para un examen, al entregar. Pregunta por pregunta sirve para practicar.',
    behaviours: {
      DEFERRED: 'Al entregar',
      IMMEDIATE: 'Pregunta por pregunta, sin cambiarla después',
      INTERACTIVE: 'Pregunta por pregunta, con hasta 3 oportunidades',
    } satisfies Record<QuizSettings['behaviour'], string>,
    tries: 'Cada error resta un tercio del puntaje de esa pregunta.',
    expired: 'Al acabarse el tiempo',
    expiredHint: 'Qué pasa con quien no alcanzó a entregar.',
    expireds: {
      SUBMIT: 'Se entrega solo',
      GRACE: 'Tiene unos minutos más, solo para entregar',
      DISCARD: 'Si no entregó, no cuenta',
    } satisfies Record<QuizSettings['expired'], string>,
    grace: 'Minutos para entregar',
    graceHint: 'En ese rato ya no cambia sus respuestas.',
    delay: 'Minutos de espera entre intentos',
    delayHint: 'Con 0 empieza otro enseguida. Un día son 1440.',
    penalty: 'Cada error resta, en %',
    penaltyHint: 'Del puntaje de esa pregunta. En blanco no resta.',
    partial: 'Vale lo que acertó a medias',
    partialHint: 'En las de varias respuestas o de relacionar. Sin marcar, es todo o nada.',
    bands: 'Retroalimentación según la nota (opcional)',
    bandsHint: 'La lee el alumno junto a su resultado. Sin ninguna, ve solo su nota.',
    addBand: 'Agregar una retroalimentación',
    from: 'Desde, en %',
    message: 'Retroalimentación',
    access: 'Quién puede entrar',
    accessNow: 'La clave, las redes y las salidas valen apenas guardas, sin publicar otra vez.',
    hasCode: 'Pide una clave para empezar',
    hasCodeHint: 'La dices en el aula: así nadie lo abre antes ni desde otro lugar.',
    code: 'Clave',
    codeHint: 'De 4 a 40 letras o números. No distingue mayúsculas.',
    codeKept: 'Ya tiene una clave. Escribe otra solo si quieres cambiarla.',
    networks: 'Solo desde estas redes (opcional)',
    networksHint: 'Una por línea, por ejemplo 192.168.1.0/24. Pídela a quien administra la red.',
    maxExits: 'Entregar solo al salir de la ventana (opcional)',
    maxExitsHint:
      'Cuántas salidas. Vacío: solo se registran. Avisa que salió, pero no impide copiar.',
    summary: 'Así queda',
    fix: 'Falta corregir:',
    review: 'Revisa:',
  },
  say: {
    window: (from: string, to: string) => ended(`Abre el ${from} y cierra el ${to}`),
    opens: (at: string) => ended(`Abre el ${at}`),
    until: (at: string) => ended(`Está abierto hasta el ${at}`),
    always: 'Está siempre abierto.',
    lasts: (n: number) => `Cada alumno tiene ${lasting(n)}.`,
    noLimit: 'No hay límite de tiempo.',
    each: (n: number) => `Hay ${seconds(n)} para cada pregunta.`,
    grace: (n: number) => `Después tiene ${minutes(n)} para entregar, sin cambiar nada.`,
    discard: 'Si no entrega a tiempo, no cuenta.',
    size: (n: number, points: number) =>
      `${plural(n, 'pregunta', 'preguntas')}, ${plural(points, 'punto', 'puntos')}.`,
    penalty: (n: number) => `Cada error resta ${String(n)} % de su valor.`,
    one: 'Un solo intento.',
    many: (n: number) => `${String(n)} intentos.`,
    forward: 'No puede volver a una página anterior.',
    code: 'Pide clave.',
    networks: 'Solo desde las redes indicadas.',
    exits: (n: number) => `Se entrega solo a la salida número ${String(n)}.`,
  },
  warn: {
    empty: 'Todavía no tiene preguntas.',
    order: 'La fecha de cierre es anterior a la de apertura.',
    window: (lasts: number, open: number) =>
      `Dura ${lasting(lasts)}, pero solo está abierto ${lasting(open)}. Nadie tendría el tiempo completo.`,
    short: (each: number) => `Son ${each.toFixed(1)} minutos por pregunta: es muy poco.`,
    again: 'Ve las respuestas correctas y todavía puede volver a intentarlo.',
    others: 'Quien termina primero ve las respuestas mientras otros siguen rindiendo.',
  },
  cover: {
    rules: 'Antes de empezar',
    grace: (n: number) =>
      `Al acabarse el tiempo tienes ${minutes(n)} para entregar, sin cambiar nada.`,
    discard: 'Tienes que entregar antes de que se acabe el tiempo. Si no, no cuenta.',
    each: (n: number) =>
      `Tienes ${seconds(n)} para cada pregunta. Al acabarse, pasas a la siguiente con lo que hayas respondido.`,
    forward: 'Solo avanzas: no podrás volver a una página que ya pasaste.',
    IMMEDIATE: 'Compruebas pregunta por pregunta. Lo que compruebas ya no se cambia.',
    INTERACTIVE:
      'Compruebas pregunta por pregunta, con hasta 3 oportunidades. Cada error resta un tercio.',
    penalty: (n: number) =>
      `Cada error resta ${String(n)} % del puntaje de esa pregunta. En blanco no resta.`,
    noted: 'Si sales de esta ventana, tu docente lo ve.',
    exits: (n: number) =>
      n === 1
        ? 'Si sales de esta ventana, el examen se entrega solo.'
        : `Si sales de esta ventana ${String(n)} veces, el examen se entrega solo.`,
    extra: 'Tienes más tiempo que los demás: ya está contado.',
    code: 'Clave',
    codeHint: 'Te la da tu docente.',
    outside: 'Este examen solo se rinde desde la red de tu institución.',
    next: (at: string) => ended(`Puedes empezar otro intento desde el ${at}`),
  },
  run: {
    page: (n: number, total: number) => `Página ${String(n)} de ${String(total)}`,
    nextPage: 'Siguiente página',
    leave: '¿Pasar a la página siguiente?',
    leaveOne: '¿Pasar a la siguiente pregunta?',
    leaveDetail: (n: number) =>
      n === 1
        ? 'Dejas 1 pregunta sin responder y no podrás volver.'
        : `Dejas ${String(n)} preguntas sin responder y no podrás volver.`,
    leaveYes: 'Sí, pasar',
    ahead: (n: number) =>
      n === 1 ? 'Te falta ver 1 pregunta.' : `Te falta ver ${String(n)} preguntas.`,
    checking: 'Comprobando…',
    check: 'Comprobar',
    again: 'Comprobar otra vez',
    send: 'Enviar',
    grace: 'Se acabó el tiempo para responder. Lo que guardaste sigue ahí: entrégalo ahora.',
    over: 'Se acabó el tiempo.',
    own: 'Tiempo para esta pregunta',
    ownSoon: 'Quedan 10 segundos para esta pregunta.',
    ownOver: 'Se acabó el tiempo de esta pregunta. Se guardó lo que respondiste.',
    offline: 'Sin conexión. Sigue respondiendo: se guarda cuando vuelva.',
    exits: (n: number, max: number) =>
      `Saliste de la ventana ${String(n)} de ${String(max)} veces. A la última se entrega solo.`,
  },
  reasons: {
    SUBMITTED: null,
    TIME: 'Se entregó al acabarse el tiempo.',
    TEACHER: 'Lo cerró tu docente.',
    EXITS: 'Se entregó solo, por las veces que saliste de la ventana.',
    DISCARDED: 'No se entregó a tiempo: este intento no cuenta.',
  },
  notCounted: 'No cuenta',
  board: {
    title: 'Cómo van los alumnos',
    empty: 'Todavía no hay alumnos en este curso.',
    running: (n: number) =>
      n === 1 ? '1 persona está rindiendo ahora.' : `${String(n)} personas están rindiendo ahora.`,
    done: (n: number, total: number) =>
      `${String(n)} de ${plural(total, 'alumno', 'alumnos')} ya entregaron.`,
    tabs: { people: 'Alumnos', questions: 'Análisis por pregunta' },
    student: 'Alumno',
    state: 'Cómo va',
    answered: 'Respondidas',
    time: 'Tiempo',
    outs: 'Salidas y cortes',
    grade: 'Nota',
    actions: 'Acciones',
    states: {
      NONE: 'No empezó',
      IN_PROGRESS: 'Rindiendo',
      IN_REVIEW: 'Por corregir',
      FINISHED: 'Entregado',
      EXPIRED: 'No cuenta',
    } as Record<string, string>,
    reasons: {
      TIME: 'al acabarse el tiempo',
      TEACHER: 'lo cerró su docente',
      EXITS: 'por salir de la ventana',
      DISCARDED: 'no entregó a tiempo',
    } as Record<string, string>,
    attempt: (n: number) => `Intento ${String(n)}`,
    left: (time: string) => `Quedan ${time}`,
    exits: (n: number) => plural(n, 'salida', 'salidas'),
    cuts: (n: number) => plural(n, 'corte', 'cortes'),
    clue: 'Una salida o un corte es un indicio, no una falta: puede ser una llamada o el internet.',
    all: 'Marcar a todos los alumnos',
    choose: (name: string) => `Marcar a ${name}`,
    except: (n: number) => (n === 0 ? 'Dar más tiempo' : `Dar más tiempo (${String(n)})`),
    exceptHint: 'Marca a los alumnos que necesitan más tiempo, otra fecha u otro intento.',
    changeCode: 'Cambiar la clave',
    setCode: 'Poner una clave',
    codeTitle: 'Clave para empezar',
    codeHint: 'Vale desde ahora. A quien ya empezó no le afecta.',
    noCode: 'Quitar la clave',
    saveCode: 'Guardar la clave',
    exceptTitle: 'Más tiempo, otra fecha u otro intento',
    percent: 'Tiempo de más, en %',
    percentEach: (n: number) => `Con 50, tendría ${seconds(Math.ceil(n * 1.5))} por pregunta.`,
    percentHint: (n: number) => `Con 50, tendría ${lasting(Math.ceil(n * 1.5))}.`,
    moreAttempts: 'Intentos de más',
    until: 'Puede rendir hasta',
    untilHint: (at: string) => ended(`Para los demás cierra el ${at}`),
    reason: 'Motivo (opcional)',
    reasonHint: 'Solo lo ve el personal del curso.',
    save: 'Guardar',
    clear: 'Quitar la excepción',
    own: {
      percent: (n: number) => `+${String(n)} % de tiempo`,
      attempts: (n: number) => `+${plural(n, 'intento', 'intentos')}`,
      until: (at: string) => `hasta el ${at}`,
    },
    close: 'Cerrar',
    closeOf: (name: string) => `Cerrar el examen de ${name}`,
    closeTitle: (name: string) => `¿Cerrar el examen de ${name}?`,
    closeDetail: 'Se entrega con lo que haya respondido. No se puede reabrir.',
    closeReason: 'Por qué lo cierras',
    closeYes: 'Sí, cerrarlo',
    log: 'Ver',
    logOf: (name: string) => `Ver las salidas de ${name}`,
    logTitle: (name: string) => `Qué pasó durante el examen de ${name}`,
    events: {
      LEFT: 'Salió de la ventana',
      BACK: 'Volvió',
      OFFLINE: 'Se cortó su conexión',
      ONLINE: 'Volvió la conexión',
      SENT: 'Se entregó',
    } satisfies Record<ExamEvent['kind'], string>,
  },
  analysis: {
    none: 'Todavía nadie termina este examen.',
    first: 'Cuenta el primer intento de cada alumno.',
    question: 'Pregunta',
    answers: 'Respuestas',
    right: 'Acierto',
    tells: 'Distingue a quien sabe',
    chosen: 'La más elegida',
    wrong: (n: number, of: number) =>
      n === 0
        ? 'Nadie la falló'
        : n === 1
          ? `Falló 1 de ${String(of)}`
          : `Fallaron ${String(n)} de ${String(of)}`,
    few: (n: number) => `Con ${String(n)} respuestas se verá si distingue a quien sabe.`,
    level: (n: number) => (n >= 30 ? 'Bien' : n >= 10 ? 'Poco' : 'Casi nada'),
    points: (n: number) => `${n > 0 ? '+' : ''}${String(n)} puntos`,
    help: 'Compara el tercio con mejor nota y el tercio con peor nota. Si aciertan casi igual, revisa la pregunta.',
  },
};
