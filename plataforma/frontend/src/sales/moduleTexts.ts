import { dayOf, plainDay } from '../dates';
import {
  type Buyers,
  type DueBy,
  type DueFilter,
  type Every,
  type FirstPart,
  money,
  type Order,
  type Overdue,
} from './api';

/** Por qué espera un módulo que se paga. */
export interface Waits {
  at: string | null;
  part?: number | null;
  paid?: boolean;
  amount?: string | null;
  review?: boolean;
  needs?: { item: string | null; on: string | null; any: boolean } | null;
}

const count = (n: number) => (n === 1 ? '1 cuota' : `${String(n)} cuotas`);

const periods = {
  DAY: ['día', 'días'],
  WEEK: ['semana', 'semanas'],
  MONTH: ['mes', 'meses'],
} satisfies Record<Every, [string, string]>;
/** El plazo, como plazo: «Tienes plazo hasta el 30 de enero». */
const until = (day: string | null, who: string) =>
  day === null
    ? ''
    : day < dayOf()
      ? ` El plazo venció el ${plainDay(day)}.`
      : ` ${who} plazo hasta el ${plainDay(day)}.`;
/** Lo que hace falta además de pagar. */
const besides = (needs: Waits['needs']) => {
  const { item = null, on = null, any = false } = needs ?? {};
  if (item !== null)
    return ` y terminar «${item}»${on === null ? '' : `, ${any ? 'o ' : ''}desde el ${plainDay(on)}`}`;
  return on === null ? '' : `, desde el ${plainDay(on)}`;
};
/** Cuándo se abre lo que ya está pagado. */
const later = ({ needs, at }: Waits) => {
  const { item = null, on = null, any = false } = needs ?? { on: at };
  if (item !== null)
    return `al terminar «${item}»${on === null ? '' : any ? ` o el ${plainDay(on)}, lo que ocurra primero` : `, desde el ${plainDay(on)}`}`;
  return on === null ? 'pronto' : `el ${plainDay(on)}`;
};

/** Vender un curso por módulos: cada pago abre los suyos. */
export const texts = {
  initial: 'Inicial',
  partName: (part: number) => (part === 0 ? 'Inicial' : `Cuota ${String(part)}`),
  /** De una orden: «Pago inicial», «Cuota 2 de 5». */
  orderPart: (o: Pick<Order, 'kind' | 'part' | 'parts'>) =>
    o.kind === 'INITIAL'
      ? 'Pago inicial'
      : o.kind === 'MODULE'
        ? `Cuota ${String(o.part - 1)} de ${String(o.parts - 1)}`
        : `Cuota ${String(o.part)} de ${String(o.parts)}`,
  opens: (modules: string[]) => `Abre ${modules.map((m) => `«${m}»`).join(', ')}`,
  columns: ['Pago', 'Monto', 'Abre', 'Plazo máximo'],
  /** Encima de la tabla: qué significa la fecha. */
  opening: (by: DueBy) =>
    `Cada módulo se abre apenas lo pagas. ${by === 'DONE' ? 'No hay fechas: cada cuota se paga al terminar el módulo anterior.' : 'La fecha es el plazo máximo para pagarlo, no el día en que se abre.'}`,
  /** En la fila de cada cuota: cuándo toca. */
  when: (after: string, day: string | null) =>
    `Se habilita al terminar «${after}»${day === null ? '' : `, o el ${day}: lo que ocurra primero`}`,
  nothingNew: 'No abre nada nuevo',
  total: (amount: string) => `Total: ${amount}`,
  buyer: 'Así lo verá quien compra',
  from: (amount: string) => `Desde ${amount}`,
  toStart: 'para empezar',
  whole: (total: string, parts: number) => `${total} en total: inicial y ${count(parts)}`,
  about: (initial: string, parts: number, total: string) =>
    `inicial de ${initial} y ${count(parts)}, ${total} en total`,
  rules: {
    inOrder: 'Cada módulo se abre con su pago y al aprobar el anterior.',
    waits: 'Si te atrasas, conservas lo que ya abriste y el siguiente módulo espera.',
    certificate: 'El certificado se entrega al aprobar y completar los pagos.',
    pace: {
      DATE: 'Cada módulo se abre en su fecha, aunque pagues antes.',
      DONE: 'Cada módulo se abre al terminar el anterior, aunque pagues antes.',
      FIRST:
        'Cada módulo se abre al terminar el anterior o en su fecha, lo que ocurra primero, aunque pagues antes.',
    } satisfies Record<DueBy, string>,
  },
  setup: {
    first: 'Pago inicial (S/)',
    count: 'Número de cuotas',
    listed: 'A la venta',
    countHint: 'De 1 a 11.',
    each: 'Cada cuota (S/)',
    eachOf: (n: number) => `Cuota ${String(n)} (S/)`,
    different: 'Cada cuota con su propio monto',
    dueBy: 'Qué habilita la siguiente cuota',
    dueBys: {
      FIRST: 'Lo que ocurra primero (recomendado)',
      DATE: 'Su fecha',
      DONE: 'Terminar el módulo anterior',
    } satisfies Record<DueBy, string>,
    dueByIs: {
      FIRST: 'El que avanza rápido paga y sigue. El que va lento igual tiene un plazo.',
      DATE: 'Cada cuota tiene su día en el calendario.',
      DONE: 'Sin fechas. Ten en cuenta: quien nunca termina el módulo 1 nunca debe la cuota siguiente. Al terminarlo, tiene 3 días para pagarla.',
    } satisfies Record<DueBy, string>,
    finish: {
      DONE: 'Un módulo se da por terminado al completar todo lo obligatorio que lleva: la misma regla del curso.',
      PASS: 'Un módulo se da por terminado al completar todo lo obligatorio y aprobarlo con su nota mínima: la misma regla del curso.',
    },
    companies: 'A una empresa siempre se le cobra por fecha.',
    adds: (n: number) =>
      n === 1
        ? 'Se agregará la condición de pago al módulo del curso: se abre con su cuota.'
        : `Se agregará la condición de pago a los ${String(n)} módulos: cada uno se abre con su cuota.`,
    drops: (n: number) =>
      `Se quitará la condición de pago ${n === 1 ? 'del módulo' : `de los ${String(n)} módulos`}. Quien entre desde entonces lo tendrá todo abierto. Lo ya vendido no cambia.`,
    firstPart: 'La primera cuota se paga',
    firstParts: (every: number, unit: Every): Record<FirstPart, string> => ({
      SAME_DAY: 'El mismo día del pago inicial',
      NEXT_MONTH: `${every === 1 ? (unit === 'WEEK' ? 'Una' : 'Un') : String(every)} ${periods[unit][every === 1 ? 0 : 1]} después`,
      DATE: 'En una fecha fija',
    }),
    firstOn: 'Qué día',
    initialOpens: 'El pago inicial abre',
    initialOptions: { no: 'Solo la bienvenida', yes: 'La bienvenida y el módulo 1' },
    write: 'Escribe los montos para ver cómo queda.',
    waiting: 'Calculando…',
    needsAmounts: 'Escribe el pago inicial y las cuotas.',
    needsFirst: 'Escribe el pago inicial.',
    needsPart: 'Escribe cuánto es cada cuota.',
    needsDay: 'Elige el día.',
    discountHint: 'De 0 a 90.',
    discount: 'Descuento por pagar todo junto (%)',
    full: (amount: string) => `Pagando todo junto: ${amount}`,
    sellsTo: 'Le vendes a',
    buyers: {
      ALL: 'Personas y empresas',
      PEOPLE: 'Solo personas',
      COMPANIES: 'Solo empresas',
    } satisfies Record<Buyers, string>,
    late: 'Si se atrasa',
    lates: {
      wait: 'Conserva lo abierto; el siguiente módulo espera',
      open: 'Se le avisa, pero nada se detiene',
    },
    more: 'Más opciones: cada cuánto vence y qué abre cada pago',
    due: 'Vence',
    dues: {
      same: 'Cada mes, el mismo día de la compra',
      fixed: 'Un día fijo de cada mes',
      WEEK: 'Por semanas',
      DAY: 'Por días',
    },
    every: (unit: Every) =>
      unit === 'WEEK' ? 'Cada cuántas semanas' : `Cada cuántos ${periods[unit][1]}`,
    everyHint: 'De 1 a 31.',
    advance: 'El alumno puede adelantar cuotas y avanzar',
    advanceHint: 'Sin esta marca, cada módulo espera su momento aunque ya esté pagado.',
    dueDay: 'Día del mes',
    dueDayHint: 'Si un mes no lo tiene, vence el último.',
    toOpen: 'Para abrir un módulo',
    toOpens: { pay: 'Solo el pago', order: 'El pago y aprobar el anterior' },
    which: 'Qué abre cada pago',
    whichOf: (title: string) => `«${title}» se abre con`,
    none: 'Ningún pago',
    sample: 'Sin costo',
    again: 'Volver a un módulo por cuota',
    check: 'Revisa esto:',
    idle: 'el participante pagará y no tendrá qué estudiar durante un tiempo. ¿Quieres que el pago inicial abra el módulo 1?',
    idleYes: 'Sí, que lo abra',
    unopened: (title: string) => `«${title}» no se abre con ningún pago.`,
    empty: (part: number) => `La cuota ${String(part)} no abre nada nuevo.`,
    fill: 'Añadir los módulos que faltan',
    created: (n: number) => (n === 1 ? 'Se creó 1 módulo' : `Se crearon ${String(n)} módulos`),
    undo: 'Deshacer',
    isNew: (title: string) => `${title} (nuevo)`,
    kept: (n: number) =>
      n === 1
        ? 'Un módulo ya tiene contenido y se quedó.'
        : `${String(n)} módulos ya tienen contenido y se quedaron.`,
    sold: 'Lo que cambies rige para las ventas nuevas. Lo vendido conserva su calendario.',
    certificate: 'Entrega el certificado al aprobar y completar los pagos',
    certificateHint: 'Quien compra lo ve antes de pagar.',
  },
  buy: {
    how: 'Cómo quieres pagar',
    apart: 'Un pago por módulo',
    together: (amount: string, percent: number) =>
      percent > 0
        ? `Todo junto: ${amount}, con ${String(percent)} % menos`
        : `Todo junto: ${amount}`,
    today: (amount: string) => `Hoy pagas ${amount} para empezar.`,
  },
  /** En «Contenido», para quien arma el curso. */
  missing: {
    said: (parts: number[]) =>
      parts.length === 1
        ? `La cuota ${String(parts[0])} no abre ningún módulo. ¿Falta crearlo?`
        : `Las cuotas ${parts.slice(0, -1).join(', ')} y ${String(parts.at(-1))} no abren ningún módulo. ¿Falta crearlos?`,
    add: (n: number) => (n === 1 ? 'Añadir el módulo' : `Añadir ${String(n)} módulos`),
  },
  pay: {
    count: 'Cuántos pagos haces',
    countReported: 'Cuántos pagos hiciste en esa operación',
    option: (names: string, amount: string) => `${names}: ${amount}`,
    span: (first: string, last: string) => (first === last ? first : `${first} a ${last}`),
    together: (n: number) => `${String(n)} cuotas en un solo pago`,
    opened: 'Se abre al confirmarse el pago.',
  },
  register: {
    how: 'Cómo paga',
    hows: { modules: 'Un pago por módulo', whole: 'Un solo monto, o en cuotas iguales' },
    paid: 'Qué te pagó ya',
    paidOption: (parts: number, amount: string) =>
      parts === 1 ? `El pago inicial: ${amount}` : `El inicial y ${count(parts - 1)}: ${amount}`,
  },
  prices: {
    unready: 'Un módulo no se abre con ningún pago: no se ofrece.',
    change: 'Cambiar en el curso',
  },
  company: {
    hows: {
      modules: 'Un cobro por fecha para todo el grupo',
      whole: 'Un solo monto por todos',
    },
    each: 'Por cada persona:',
    oneCharge:
      'Se junta todo en un solo cobro por fecha, a nombre de la empresa. Al confirmarlo se abre el módulo a todo el grupo.',
    charges: 'Cobros',
    charge: (n: number, of: number) => `Cobro ${String(n)} de ${String(of)}`,
    status: { PENDING: 'Por cobrar', PAID: 'Pagado', CANCELLED: 'Ya no se cobra' },
    people: (n: number) => (n === 1 ? '1 persona' : `${String(n)} personas`),
    joins: 'Quien entra ahora',
    join: {
      now: 'Paga desde el siguiente cobro',
      catchUp: 'Se pone al día: su parte de lo ya pagado se suma al siguiente cobro',
    },
    leave: 'Retirar',
    leaveTitle: (who: string) => `¿Retirar a ${who}?`,
    leaveDetail:
      'Sale de los cobros que faltan. Conserva lo que ya abrió, su avance y su certificado, si lo terminó.',
    left: (day: string) => `Se retiró el ${day}`,
  },
  dues: {
    late: 'Vencido',
    due: 'Por vencer',
    owing: 'Personas con deuda',
    filter: 'Qué cuotas ver',
    filters: {
      LATE: 'Vencidas',
      WEEK: 'Vencen esta semana',
      DUE: 'Por vencer',
      PAID: 'Pagadas',
    } satisfies Record<DueFilter, string>,
    empty: {
      LATE: 'No hay cuotas vencidas.',
      WEEK: 'Ninguna cuota vence esta semana.',
      DUE: 'No hay cuotas por vencer.',
      PAID: 'Todavía no se pagó ninguna cuota.',
    } satisfies Record<DueFilter, string>,
    search: 'Buscar por persona, empresa o curso',
    noMatch: 'Ninguna cuota coincide con lo que buscas.',
    columns: ['Persona', 'Curso', 'Cuota', 'Importe', 'Vence', 'Estado'],
    label: 'Cuotas por cobrar',
    one: 'cuota',
    many: 'cuotas',
    who: 'Quién debe',
    whos: { '': 'Personas y empresas', PERSON: 'Personas', COMPANY: 'Empresas' },
    from: 'Vence desde',
    to: 'Vence hasta',
    min: 'Importe desde',
    max: 'Importe hasta',
    company: 'Empresa',
    lateDays: (n: number) => (n === 1 ? 'Vencida, 1 día' : `Vencida, ${String(n)} días`),
    noDay: 'Al terminar el módulo anterior',
    states: { PENDING: 'Por vencer', REVIEW: 'Por confirmar', PAID: 'Pagada' },
    paidOn: (day: string) => `Pagada el ${day}`,
    pay: 'Registrar pago',
    payDetail: (who: string, amount: string) =>
      `¿Cómo pagó ${who} los ${amount}? Al confirmar, se abre lo que esperaba este pago.`,
    paid: (who: string) => `Listo. Se registró el pago de ${who}.`,
    remind: 'Recordar',
    reminded: '✓ Avisado',
    seen: 'Confirmar en Ventas',
    change: 'Cambiar',
    changeTitle: (who: string) => `Cambiar la cuota de ${who}`,
    what: 'Qué quieres hacer',
    whats: { move: 'Darle otra fecha', drop: 'Anularla: ya no se cobra' },
    dropPaid: 'Anular el pago',
    dropPaidDetail:
      'La cuota vuelve a estar por pagar y el módulo que abrió se cierra. El avance se guarda. Devolver el dinero lo haces tú.',
    dropDetail: 'Si abría un módulo, se abre sin cobrar.',
    newDay: 'Nueva fecha',
    save: 'Guardar',
    rules: {
      NO_CUT: 'Una cuota vencida no corta nada: quien debe recibe un aviso.',
      KEEP_DONE:
        'A los 3 días de vencida una cuota, la persona conserva lo que terminó y lo demás espera.',
      CLOSE_COURSE: 'A los 3 días de vencida una cuota, el curso entero queda en espera.',
    } satisfies Record<Overdue, string>,
    ruleModules:
      'En los cursos por módulos se conserva lo abierto y solo espera el siguiente, salvo que el curso diga otra cosa. Nunca se interrumpe un examen empezado.',
  },
  learn: {
    /** «Cuota 3 · S/ 100». Vacío: no es de una cuota suya. */
    title: ({ part = null, amount = null }: Waits) =>
      part === null && amount === null
        ? ''
        : `${part === null ? 'Pago del curso' : part === 0 ? 'Pago inicial' : `Cuota ${String(part)}`}${amount === null ? '' : ` · ${money(amount)}`}`,
    /** Que se abre al pagarla va antes que el plazo: la fecha no es el día en que se abre. */
    detail: (w: Waits) =>
      w.part == null && w.amount == null && w.at === null
        ? 'Se abre al completar tus pagos'
        : w.paid
          ? `Ya la pagaste. Se abre ${later(w)}.`
          : w.review
            ? 'Ya avisaste tu pago. Se abre apenas lo confirmen.'
            : `Se abre ${w.needs ? `al pagarla${besides(w.needs)}` : 'apenas la pagues'}.${until(w.at, 'Tienes')}`,
    company: (w: Waits) =>
      w.paid
        ? `Tu empresa ya pagó. Se abre ${later(w)}.`
        : w.at === null
          ? 'Se abre cuando tu empresa complete los pagos'
          : `Lo paga tu empresa. Se abre ${w.needs ? `cuando pague${besides(w.needs)}` : 'apenas pague'}.${until(w.at, 'Tiene')}`,
    /** En una sola línea. */
    mine: (w: Waits): string =>
      [texts.learn.title(w), texts.learn.detail(w)].filter(Boolean).join('. '),
    short: (w: Waits & { company: boolean }) =>
      w.paid
        ? 'Pagado'
        : w.company
          ? 'Lo paga tu empresa'
          : w.review
            ? 'Pago por confirmar'
            : 'Por pagar',
    pay: (amount: string | null | undefined) => (amount ? `Pagar ${money(amount)}` : 'Pagar'),
    payAndGo: (amount: string | null | undefined) =>
      amount ? `Pagar ${money(amount)} y seguir` : 'Pagar y seguir',
    opened: (title: string) => `Listo: ya se abrió «${title}».`,
  },
};
