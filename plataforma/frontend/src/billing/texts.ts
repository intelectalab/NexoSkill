import { plainDay } from '../dates';
import type { Limit, Method, Period, PlanState } from './api';

const number = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 });

/** «1.5 GB», «150», y «Sin límite» si no hay número. */
export const amount = (key: string, value: Limit) =>
  value === null
    ? 'Sin límite'
    : key !== 'STORAGE_MB'
      ? number.format(value)
      : value >= 1024
        ? `${number.format(value / 1024)} GB`
        : `${number.format(value)} MB`;

/** «Enero de 2027», de «2027-01». */
export const monthName = (month: string) => {
  const said = new Date(`${month}-15T12:00:00`).toLocaleDateString('es-PE', {
    month: 'long',
    year: 'numeric',
  });
  return said.charAt(0).toUpperCase() + said.slice(1);
};

/** Cómo se llama lo que se cuenta. De los alumnos se dice cuáles: no son todos los matriculados. */
export const countedName = ({ key, name }: { key: string; name: string }) =>
  key === 'STUDENTS' ? 'Alumnos que entraron este mes' : name;

export const states: Record<PlanState, string> = {
  TRIAL: 'En prueba',
  ACTIVE: 'Al día',
  LATE: 'Pago atrasado',
  READ_ONLY: 'Solo lectura',
  ENDED: 'Cerrada',
};
export const methods: Record<Method, string> = {
  YAPE: 'Yape',
  TRANSFER: 'Transferencia',
  DEPOSIT: 'Depósito',
};
export const periods: Record<Period, string> = {
  MONTH: 'Al mes',
  CYCLE: 'Por ciclo',
  YEAR: 'Al año',
};

export const texts = {
  title: 'Plan y consumo',
  none: 'Tu institución no tiene límites de plan.',
  noneAbout: 'Si algo cambia, lo verás aquí y te avisaremos antes.',
  mine: 'Mi plan',
  want: 'Quiero cambiar de plan',
  plan: (name: string) => `Plan ${name}`,
  trialUntil: (date: string) => `Tu prueba termina el ${plainDay(date)}.`,
  renews: (date: string, price: string) => `Se renueva el ${plainDay(date)} por ${price}.`,
  late: (date: string) =>
    `Venció el ${plainDay(date)}. Todo sigue funcionando mientras registramos tu pago.`,
  readOnly: (date: string) =>
    `Todos pueden entrar, mirar y descargar, pero no se puede agregar ni publicar. Si no se renueva, se cierra el ${plainDay(date)}.`,
  open: 'No tiene fecha de renovación.',
  usage: 'Lo que usas',
  seeUse: 'Ver plan y consumo',
  thanks: 'Tienes más de lo que trae tu plan',
  thanksOf: (name: string, limit: string, until: string | null) =>
    `${name}: ${limit}${until === null ? '' : `, hasta el ${plainDay(until)}`}.`,
  of: (used: string, limit: string) => `${used} de ${limit}`,
  free: (used: string) => `${used}, sin límite`,
  full: 'Llegaste al límite',
  near: 'Cerca del límite',
  over: 'Más de lo que trae el plan. Todos siguen entrando.',
  apart: (size: string) => `Las entregas de los alumnos ocupan ${size} más. No cuentan en el plan.`,
  active: {
    title: 'Alumnos que entraron cada mes',
    about:
      'Se cuenta a cada alumno que entró al menos una vez en el mes. El matriculado que no entró no cuenta.',
    count: (n: number) => `${number.format(n)} ${n === 1 ? 'alumno' : 'alumnos'}`,
    soFar: 'hasta hoy',
    unnamed: (n: number) =>
      n === 1
        ? '1 ya se eliminó y no tiene nombre'
        : `${number.format(n)} ya se eliminaron y no tienen nombre`,
    download: 'Descargar en Excel',
    downloadOf: (month: string) => `Descargar en Excel los alumnos de ${month.toLowerCase()}`,
  },
  includes: 'Qué incluye',
  yes: 'Incluido',
  no: 'No incluido',
  changes: (date: string) => `Tu plan cambia el ${plainDay(date)}`,
  kept: 'Nada de lo que ya tienes se borra.',
  payments: 'Pagos',
  noPayments: 'Todavía no hay pagos registrados.',
  covers: (from: string, to: string) => `Del ${plainDay(from)} al ${plainDay(to)}`,
  operation: (n: string) => `Operación ${n}`,
  ask: {
    title: '¿Qué plan te interesa?',
    about: 'Te escribimos para coordinar el cambio. Tu plan no cambia hasta que lo confirmes.',
    plan: 'Plan',
    other: 'Otro, quiero conversarlo',
    message: 'Cuéntanos qué necesitas',
    coupon: 'Código de descuento (opcional)',
    teacher:
      '¿Un docente les presentó NexoSkill? Cuéntalo en el mensaje: podemos agradecerle con más espacio o créditos en su cuenta. No se paga ninguna comisión.',
    couponHint: 'La rebaja se aplica al primer pago del plan.',
    send: 'Enviar',
    cancel: 'Cancelar',
    sent: 'Recibimos tu pedido. Te escribiremos al correo de tu cuenta.',
    month: (price: string) => `${price} al mes`,
  },
};
