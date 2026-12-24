import type { Lock } from '../courses/api';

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
    adult: 'Soy adulto',
  },
  expired: {
    title: 'El código ya venció',
    button: 'Ir al ingreso',
  },
  home: {
    hello: (name: string) => `¡Hola, ${name}!`,
    ask: '¿A qué quieres jugar?',
    empty: 'Todavía no hay juegos. ¡Vuelve pronto!',
    stars: (n: number) => (n === 1 ? 'Tienes 1 estrella' : `Tienes ${String(n)} estrellas`),
    back: 'Ir a mis mundos',
    news: 'Avisos',
    leave: 'Salir',
    leaveAsk: '¿Quieres salir?',
    leaveYes: 'Sí, salir',
    leaveNo: 'Seguir jugando',
  },
  world: {
    ask: 'Toca el que brilla.',
    done: '¡Terminaste este mundo!',
    empty: 'Aquí todavía no hay juegos.',
    next: 'Sigue este',
    locked: (lock: Lock) => {
      if (lock.reason === 'AFTER') return `Primero termina: ${lock.item}`;
      if (lock.reason === 'PAYMENT' || lock.reason === 'TRIAL') return 'Este todavía no se abre';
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
  /** Al comprobar una respuesta. Equivocarse no resta: siempre se sigue. */
  answers: {
    CORRECT: '¡Muy bien!',
    PARTIAL: '¡Casi todo!',
    WRONG: 'Era otra. ¡Sigue jugando!',
    SENT: '¡Listo! Tu docente lo va a ver.',
    RETRY: '¡Casi! Prueba otra vez.',
  },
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
};
