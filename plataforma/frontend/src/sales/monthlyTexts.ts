import type { MonthFilter, MonthState } from './monthlyApi';

const month = (first: string) =>
  new Date(`${first}T12:00:00`).toLocaleDateString('es-PE', { month: 'long' }).toLowerCase();

export const monthName = month;
/** Se abre cargando la página entera: ahí corre el formulario de Culqi (docker/prod/Caddyfile). */
export const monthPath = (id: string, child: string | null) =>
  `/pagos/pagar/${id}${child === null ? '' : `?de=${child}`}`;

export const monthlyTexts = {
  about:
    'La inscripción la cobras y registras tú. Esto es el cobro que se repite cada mes mientras estudian. El dinero entra a la cuenta de tu institución.',
  on: 'Cobrar cada mes',
  who: {
    FAMILY: 'Lo paga la familia. El alumno no ve montos.',
    STUDENT: 'El alumno lo ve en «Mis pagos».',
  },
  name: 'Nombre del cobro',
  names: { FAMILY: 'Por ejemplo, Pensión', STUDENT: 'Por ejemplo, Mensualidad' },
  amount: 'Monto (S/)',
  dueDay: 'Vence el día',
  dueDayHint: 'Del 1 al 28',
  grace: 'Días de espera',
  graceHint: 'De 0 a 20',
  neverStops: 'El acceso del alumno no se corta por deuda. El aviso llega solo a la familia.',
  pause: 'Pausar el acceso si no paga',
  pauseHint: 'Después de los días de espera. Las notas y el avance se conservan.',
  start: 'Empezar a cobrar',
  startHint: {
    FAMILY:
      'Se crea un cobro por cada alumno que está en un curso, y se avisa a su familia por la plataforma y por correo cuando se acerque la fecha.',
    STUDENT:
      'Se crea un cobro por cada alumno que está en un curso, y se le avisa por la plataforma y por correo cuando se acerque la fecha.',
  },
  save: 'Guardar',
  saveHint: 'Un cambio vale para lo que falta pagar de este mes y para los meses que siguen.',
  saved: 'Se guardó.',
  stop: 'Dejar de cobrar',
  stopTitle: '¿Dejar de cobrar cada mes?',
  stopDetail:
    'No se crean más cobros ni se envían avisos, y nadie queda en pausa. Lo que ya se pagó se conserva.',
  firstOn: (day: string) => `El primer cobro vence el ${day}.`,
  paidCount: 'Pagaron este mes',
  of: (paid: number, total: number) => `${String(paid)} de ${String(total)}`,
  collected: 'Cobrado este mes',
  owed: 'Por cobrar',
  filter: 'Qué cobros ver',
  filters: {
    ALL: 'Todos',
    UNPAID: 'Sin pagar',
    PAID: 'Pagadas',
  } satisfies Record<MonthFilter, string>,
  empty: {
    ALL: 'Todavía no hay cobros. Aparecen cuando haya alumnos en un curso y se acerque la fecha.',
    UNPAID: 'Nadie debe nada.',
    PAID: 'Nadie pagó todavía este mes.',
  } satisfies Record<MonthFilter, string>,
  search: 'Buscar por nombre, correo o código',
  noMatch: 'Nadie coincide con lo que buscas.',
  columns: ['Alumno', 'Mes', 'Estado', 'Último pago'],
  paysBy: (names: string[]) => `Paga ${names.join(' y ')}`,
  noFamily: 'Sin familia confirmada: nadie recibe el aviso',
  states: {
    PAID: 'Pagada',
    DUE: 'Por vencer',
    EXTENDED: 'Con prórroga',
    LATE: 'Vencida',
    PAUSED: 'Acceso en pausa',
  } satisfies Record<MonthState, string>,
  due: (day: string) => `Vence el ${day}`,
  wasDue: (day: string) => `Venció el ${day}`,
  until: (day: string) => `Tiene hasta el ${day}`,
  what: 'Qué hacer',
  never: 'Ninguno',
  pay: 'Registrar pago',
  payDetail: (who: string, amount: string) => `${who} te pagó ${amount}.`,
  paid: (who: string) => `Se registró el pago de ${who}.`,
  undo: 'Anular pago',
  undoTitle: '¿Anular este pago?',
  undoDetail: (who: string) =>
    `El mes de ${who} vuelve a quedar sin pagar. Úsalo si se registró por error.`,
  extend: 'Dar 7 días más',
  extended: (who: string) => `${who} tiene 7 días más.`,
  checking: 'Se está comprobando un pago en línea',
  mine: {
    title: 'Mis pagos',
    family: 'Pagos',
    off: 'Tu institución no tiene cobros mensuales por aquí.',
    purchases: 'Ver mis compras',
    nothing: 'No tienes nada por pagar.',
    of: (name: string, first: string) => `${name} de ${month(first)}`,
    now: 'Pagar ahora',
    how: 'Cómo pagar',
    ask: 'Pregunta a tu institución cómo pagar.',
    byHand: 'Cuando tu institución registre el pago, lo verás aquí.',
    history: 'Historial',
    noHistory: 'Tus pagos aparecerán aquí.',
    checking: 'Estamos comprobando tu pago. No pagues otra vez.',
    paused: 'Tu acceso a los cursos está en pausa. Vuelve apenas se confirme el pago.',
  },
  payPage: {
    title: 'Pagar',
    paid: 'Pago confirmado',
    paidDetail: 'Tu institución ya lo recibió. Queda en tu historial.',
    back: 'Volver a mis pagos',
  },
};
