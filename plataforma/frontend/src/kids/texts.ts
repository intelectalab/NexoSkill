import type { Lock } from '../courses/api';
import { plainDay } from '../dates';

const day = (at: string) =>
  new Date(at).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });

/** Lo que ve y escucha un niño: una idea por pantalla, en pocas palabras. */
export const texts = {
  listen: 'Escuchar',
  loading: 'Un momentito…',
  starsOf: (got: number, of: number) => `${String(got)} de ${String(of)} estrellas`,
  faces: {
    title: '¿Quién eres?',
    ask: 'Toca tu dibujo.',
    empty: 'Todavía no hay niños que puedan entrar. Revisa la sección con tu docente.',
    room: (name: string) => `Tablet de ${name}.`,
    others: 'Otras formas de entrar',
    home: 'Con mamá o papá',
    adult: 'Soy familia o maestra',
    hello: '¡Hola!',
    closed: 'Pide a tu maestra que abra esta tablet.',
    closedDetail:
      'Maestra: en tu cuenta, entra a «Mis aulas», toca «Preparar el ingreso» y escanea el código con esta tablet, o escribe aquí sus seis números.',
    code: {
      label: 'Código de la maestra',
      open: 'Abrir el aula',
      change: 'Soy la maestra: cambiar de aula',
    },
  },
  expired: {
    title: 'El código ya venció',
    card: 'Esta tarjeta no abrió',
    cardBack: 'Volver al inicio',
    button: 'Ir al ingreso',
  },
  home: {
    hello: (name: string) => `¡Hola, ${name}!`,
    back: 'Ir al inicio',
    toClass: 'Volver a la clase',
    leave: 'Salir',
    leaveAsk: '¿Quieres salir?',
    leaveYes: 'Sí, salir',
    leaveNo: 'Seguir jugando',
  },
  asleep: {
    title: 'El colibrí tiene sueño',
    detail: (minutes: number) => `Jugaste ${String(minutes)} minutos hoy. ¡Mañana seguimos!`,
    adult: 'Soy papá, mamá o docente',
  },
  world: {
    ask: 'Toca el que brilla.',
    done: '¡Terminaste este mundo!',
    empty: 'Aquí todavía no hay juegos.',
    next: 'Sigue este',
    locked: (lock: Lock) => {
      if (lock.reason === 'AFTER') return `Primero termina: ${lock.item}`;
      if (lock.reason === 'PREVIOUS') return `Primero termina: ${lock.item}`;
      if (lock.reason === 'PAYMENT' || lock.reason === 'TRIAL' || lock.reason === 'MODULE')
        return 'Este todavía no se abre';
      if (lock.reason === 'STARTS') return `Empieza el ${plainDay(lock.at)}`;
      return lock.reason === 'OPENS' ? `Se abre el ${day(lock.at)}` : 'Este ya cerró';
    },
  },
  item: {
    ready: 'Listo',
    did: '¡Ya lo hice!',
    previous: 'Atrás',
    next: 'Sigue',
    done: ['', '¡Lo lograste!', '¡Muy bien!', '¡Excelente!'],
    wait: '¡Muy bien! Tu docente lo va a ver.',
    again: 'Otra vez',
    more: 'Más juegos',
  },
  task: { done: 'Ya lo hiciste', sent: '¡Muy bien!' },
  wall: {
    add: 'Poner una foto',
    sent: '¡Listo! Tu maestra la va a mirar.',
    waiting: 'Tu maestra todavía no la mira.',
    notThis: 'Esa foto no se puede subir. Prueba con otra.',
    photoOf: (name: string) => `Foto de ${name}`,
  },
  /** Al comprobar una respuesta. Equivocarse no resta: siempre se sigue. */
  answers: {
    CORRECT: '¡Muy bien!',
    PARTIAL: '¡Casi todo!',
    WRONG: 'Era otra. ¡Sigue jugando!',
    SENT: '¡Listo! Tu docente lo va a ver.',
    RETRY: '¡Casi! Prueba otra vez.',
  },
};

/** Las tarjetas que se imprimen. */
export const cardTexts = {
  back: 'Volver a las aulas',
  title: 'Tarjetas de los niños',
  detail:
    'Imprímelas y recórtalas. Cuando el aula está abierta en una tablet, el niño muestra su tarjeta a la cámara y entra a su espacio, sin buscar su dibujo. En cualquier otro equipo la tarjeta no abre nada.',
  print: 'Imprimir',
  empty: 'Esta aula todavía no tiene niños.',
  qr: (name: string) => `Código de ${name}`,
  change: 'Cambiar tarjeta',
  changeAsk: (name: string) => `¿Cambiar la tarjeta de ${name}?`,
  changeDetail: 'La que ya imprimiste dejará de servir. Úsalo si se perdió.',
  changeYes: 'Sí, cambiarla',
};

/** Lo que ve quien enseña. */
export const staffTexts = {
  title: 'Ingreso con dibujos',
  detail: 'Los niños entran tocando su dibujo, sin contraseña, en los equipos que tú autorices.',
  open: (until: string, devices: number) =>
    `Abierto hasta las ${until} · ${devices === 1 ? '1 equipo' : `${String(devices)} equipos`}`,
  closed: 'Cerrado',
  prepare: 'Preparar el ingreso',
  show: 'Mostrar código',
  another: 'Mostrar otro código',
  close: 'Cerrar el ingreso',
  closeDetail: 'Los niños que estén dentro saldrán y cada equipo tendrá que autorizarse de nuevo.',
  closeYes: 'Sí, cerrar',
  scan: (minutes: number) =>
    `Escanéalo con la cámara de cada tableta o teléfono del aula. El código dura ${String(minutes)} minutos; el equipo queda autorizado hasta que termine el día.`,
  qrAlt: 'Código QR para autorizar un equipo del aula',
  careful: 'No lo compartas en grupos: quien lo abra a tiempo verá los nombres y dibujos.',
  pin: 'O escribe estos números en la tablet:',
  cards: 'Tarjetas de los niños',
  copy: 'Copiar enlace',
  copied: 'Enlace copiado',
  here: 'Usar este equipo',
  hereNote: 'Tu sesión se cierra aquí y salen los dibujos.',
  children: 'Los niños y sus dibujos',
  change: (name: string, drawing: string) => `Cambiar el dibujo de ${name}. Ahora: ${drawing}`,
  noDrawing: 'sin dibujo',
  choose: (name: string) => `Elige el dibujo de ${name}`,
  swap: 'Si otro niño ya lo tiene, se lo cambian.',
  problems: {
    AUTHORIZATION: 'Falta la autorización de su familia: no puede entrar.',
    SUSPENDED: 'Su cuenta está suspendida: no puede entrar.',
  },
  back: 'Volver',
  finish: 'Listo',
  rooms: 'Mis aulas',
  games: {
    title: 'Juegos de hoy',
    detail:
      'Aparecen en el inicio de cada niño hasta el día que elijas. La familia también los ve.',
    empty: 'Todavía no asignaste juegos.',
    add: 'Asignar un juego',
    assign: 'Asignar',
    world: 'Mundo',
    which: 'Juego',
    game: (n: number) => `juego ${String(n)}`,
    dueOn: 'Hasta',
    until: (day: string) => `Hasta el ${day}`,
    done: (n: number, of: number) => `${String(n)} de ${String(of)} lo terminaron`,
    missing: 'Quién falta',
    remove: 'Quitar',
    removeYes: 'Sí, quitar',
  },
};
