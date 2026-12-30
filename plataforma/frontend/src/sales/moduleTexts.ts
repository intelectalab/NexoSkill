import { plainDay } from '../dates';
import type { Buyers, DueFilter, FirstPart, Order, Overdue } from './api';

const count = (n: number) => (n === 1 ? '1 cuota' : `${String(n)} cuotas`);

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
  columns: ['Pago', 'Cuándo', 'Monto', 'Se abre'],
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
  },
  setup: {
    first: 'Pago inicial (S/)',
    count: 'Número de cuotas',
    listed: 'A la venta',
    countHint: 'De 1 a 11.',
    each: 'Cada cuota (S/)',
    eachOf: (n: number) => `Cuota ${String(n)} (S/)`,
    different: 'Cada cuota con su propio monto',
    firstPart: 'La primera cuota se paga',
    firstParts: {
      SAME_DAY: 'El mismo día del pago inicial',
      NEXT_MONTH: 'Un mes después',
      DATE: 'En una fecha fija',
    } satisfies Record<FirstPart, string>,
    firstOn: 'Qué día',
    initialOpens: 'El pago inicial abre',
    initialOptions: { no: 'Solo la bienvenida', yes: 'La bienvenida y el módulo 1' },
    write: 'Escribe los montos para ver cómo queda.',
    waiting: 'Calculando…',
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
    more: 'Más opciones: qué día vence y qué abre cada pago',
    due: 'Vence',
    dues: { same: 'Cada mes, el mismo día de la compra', fixed: 'Un día fijo de cada mes' },
    dueDay: 'Día del mes',
    dueDayHint: 'Si un mes no lo tiene, vence el último.',
    toOpen: 'Para abrir un módulo',
    toOpens: { pay: 'Solo el pago', order: 'El pago y aprobar el anterior' },
    which: 'Qué abre cada pago',
    whichOf: (title: string) => `«${title}» se abre con`,
    none: 'Ningún pago',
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
      modules: 'Un cobro por mes para todo el grupo',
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
    company: 'Empresa',
    lateDays: (n: number) => (n === 1 ? 'Vencida, 1 día' : `Vencida, ${String(n)} días`),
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
    mine: (at: string | null) =>
      at === null ? 'Se abre al completar tus pagos' : `Se abre con tu pago del ${plainDay(at)}`,
    company: (at: string | null) =>
      at === null
        ? 'Se abre cuando tu empresa complete los pagos'
        : `Se abre cuando tu empresa pague, el ${plainDay(at)}`,
  },
};
