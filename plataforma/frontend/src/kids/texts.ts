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
    ways: { FACES: 'Tocar mi dibujo', CARD: 'Mostrar mi tarjeta', SECRET: 'Mis dibujos secretos' },
    card: {
      title: 'Muestra tu tarjeta',
      ask: 'Acércala a la cámara.',
      camera: 'Lo que ve la cámara',
      byHand: 'Pide a tu maestra que la lea con la cámara de la tablet.',
      blocked: 'La cámara no se pudo abrir. Pide ayuda a tu maestra.',
      other: 'Esa no es una tarjeta del aula.',
    },
    secret: {
      ask: 'Toca tu dibujo. Después, tus dos dibujos secretos.',
      two: 'Toca tus dos dibujos secretos',
      chosen: (n: number) => `${String(n)} de 2 elegidos`,
      back: 'Volver',
    },
    closed: 'Pide a tu maestra que abra esta tablet.',
    closedDetail:
      'Maestra: en tu cuenta, entra a «Mis aulas», toca «Preparar el ingreso» y escanea el código con esta tablet, o escribe aquí sus seis números.',
    code: {
      label: 'Código de la maestra',
      open: 'Abrir el aula',
      change: 'Soy la maestra: cambiar de aula',
    },
  },
  remembered: {
    enter: 'Entrar',
    ask: (name: string) => `¡Hola, ${name}! Toca el botón amarillo.`,
    not: (name: string) => `Este equipo no es de ${name}`,
    title: '¿Olvidar este equipo?',
    detail: 'La próxima vez habrá que pedir otro enlace a su maestra.',
    yes: 'Sí, olvidarlo',
  },
  expired: {
    home: 'Este enlace no abrió',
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
      if (lock.reason === 'CONDITIONS') {
        const before = lock.missing.find((m) => m.item !== null);
        return before ? `Primero termina: ${before.item ?? ''}` : 'Este todavía no se abre';
      }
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
  change: (name: string, drawing: string) => `Cambiar el ingreso de ${name}. Su dibujo: ${drawing}`,
  noDrawing: 'sin dibujo',
  choose: (name: string) => `Cómo entra ${name}`,
  drawing: 'Su dibujo',
  swap: 'Si otro niño ya lo tiene, se lo cambian.',
  secret: {
    title: 'Sus dibujos secretos',
    now: (one: string, two: string) => `Primero ${one}, después ${two}.`,
    change: 'Darle otros dos',
    note: 'Son pocas combinaciones: ayudan a que nadie entre por otro niño, pero no son una contraseña.',
  },
  home: {
    title: 'El equipo de su casa',
    detail: (hours: number) =>
      `La familia lo abre una sola vez en su tablet o celular. Vence en ${String(hours)} horas si nadie lo abre.`,
    create: 'Crear el enlace',
    another: 'Crear otro enlace',
    whatsapp: 'Enviar por WhatsApp',
    message: (name: string, link: string) =>
      `Hola. Con este enlace, ${name} entra a sus juegos desde casa. Ábrelo una sola vez, en el equipo que va a usar: ${link}`,
    careful: 'Envíalo solo a su familia: quien lo abra primero entra a su espacio.',
    devices: (n: number) =>
      n === 0
        ? 'Ningún equipo lo recuerda todavía.'
        : n === 1
          ? '1 equipo lo recuerda.'
          : `${String(n)} equipos lo recuerdan.`,
    forget: 'Olvidar sus equipos',
    forgetDetail: (name: string) =>
      `Los equipos que recuerdan a ${name} dejarán de abrir su espacio. Para volver a usarlos hará falta otro enlace.`,
    forgetYes: 'Sí, olvidarlos',
  },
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

/** «Cómo entran los niños», para quien administra. */
export const waysTexts = {
  title: 'Cómo entran los niños',
  detail: 'Puedes activar varias. La primera activa es la que aparece al abrir la tablet.',
  last: 'Debe quedar al menos una.',
  on: 'Activa',
  off: 'Apagada',
  mix: 'Mientras «Tocar su dibujo» siga activa, un niño puede entrar sin sus dibujos secretos.',
  room: 'En el aula',
  home: 'En casa',
  ways: {
    FACES: [
      'Tocar su dibujo',
      'La maestra abre la tablet al empezar el día y el niño toca su dibujo.',
      'room',
      'Solo funciona en las tablets que abrió la maestra, hasta que termina el día.',
    ],
    CARD: [
      'Mostrar su tarjeta',
      'Acerca a la cámara una tarjeta con su código.',
      'room',
      'Si se pierde, la maestra la cambia y la anterior deja de servir.',
    ],
    FAMILY: [
      'Con mamá o papá',
      'En casa, la familia entra con su cuenta y elige quién va a jugar.',
      'home',
      'Para volver a la parte de la familia se pide la contraseña.',
    ],
    REMEMBERED: [
      'Equipo recordado',
      'La familia abre una vez el enlace que le manda la maestra. Desde entonces, ese equipo saluda al niño por su nombre.',
      'home',
      'Úsalo solo en un equipo de la casa. La familia lo puede olvidar cuando quiera.',
    ],
    SECRET: [
      'Dibujos secretos',
      'El niño toca su dibujo y después otros dos que solo él conoce.',
      'room',
      'Para equipos compartidos. Son pocas combinaciones: no es una contraseña.',
    ],
  } satisfies Record<string, [string, string, 'room' | 'home', string]>,
};
