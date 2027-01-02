import type { Period } from '../billing/api';
import { plainDay } from '../dates';
import { soles } from '../leads/look';
import type { Health, KeptClient, Reason } from './clientsApi';

const s = (n: number, one: string, many: string) =>
  `${n.toLocaleString('es-PE')} ${n === 1 ? one : many}`;
const DAY = 86_400_000;
export const daysSince = (iso: string, now = new Date()) =>
  Math.max(
    0,
    Math.floor(
      (now.getTime() - new Date(iso.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00')).getTime()) /
        DAY,
    ),
  );
export const daysTo = (on: string, now = new Date()) =>
  Math.round((new Date(`${on}T12:00:00`).getTime() - new Date(now).setHours(12, 0, 0, 0)) / DAY);
/** Cuántos tienen cuenta, hayan entrado o no. */
export const enrolled = (c: KeptClient) => c.students.enrolled ?? c.students.used;
/** Cuántos de cada cien alumnos entraron este mes. */
export const percentIn = (c: KeptClient) =>
  enrolled(c) === 0 ? 0 : Math.min(100, Math.round((100 * c.seen) / enrolled(c)));

/** Para escribirle: el asunto y el mensaje se pueden cambiar antes de enviar. */
export type Template = 'welcome' | 'use' | 'renew' | 'late' | 'upgrade';

export const clientsTexts = {
  health: { GOOD: 'Bien', WATCH: 'Atención', RISK: 'En riesgo' } satisfies Record<Health, string>,
  fine: 'Todo en orden',
  reasons: {
    LATE: () => 'Tiene un pago vencido',
    SUSPENDED: () => 'Su aula está suspendida',
    LOW_USE: (c) => `Solo ${String(percentIn(c))} % de sus alumnos entró este mes`,
    TRIAL_ENDS: () => 'Su prueba termina pronto',
    QUIET: (c) =>
      `Nadie le escribe hace ${s(daysSince(c.talked_at ?? c.created_at), 'día', 'días')}`,
    TICKETS: (c) =>
      c.tickets === 1
        ? 'Tiene una consulta sin cerrar'
        : `Tiene ${String(c.tickets)} consultas sin cerrar`,
  } satisfies Record<Reason, (c: KeptClient) => string>,
  list: {
    title: 'Clientes',
    about: 'Cada uno tiene su aula, independiente de las demás.',
    add: 'Nuevo cliente',
    active: 'Clientes activos',
    monthly: 'Ingreso mensual',
    risk: 'En riesgo',
    renew: 'Renuevan en 30 días',
    show: 'Qué clientes ver',
    all: 'Todos',
    watch: 'Atención',
    trial: 'En prueba',
    late: 'Pago vencido',
    near: 'Cerca del límite',
    client: 'Cliente',
    health: 'Salud',
    why: 'Por qué',
    plan: 'Plan',
    students: 'Alumnos',
    renews: 'Renueva',
    amount: 'Importe',
    owner: 'Responsable',
    next: 'Próxima tarea',
    noTasks: 'Sin tareas',
    noDate: 'Sin fecha',
    of: (used: number, limit: number | null) =>
      limit === null
        ? s(used, 'alumno', 'alumnos')
        : `${used.toLocaleString('es-PE')} de ${limit.toLocaleString('es-PE')} alumnos`,
  },
  card: {
    back: 'Clientes',
    write: 'Escribir',
    open: 'Abrir su aula',
    tabs: {
      summary: 'Resumen',
      activity: 'Actividad',
      contacts: 'Contactos',
      plan: 'Plan y pagos',
      support: 'Soporte',
    },
    how: 'Cómo está',
    well: 'Entra, paga y no tiene consultas pendientes.',
    entered: 'Alumnos que entraron este mes',
    noStudents: 'Todavía no tiene alumnos.',
    inPlan: 'Alumnos del plan',
    advice: 'Qué conviene hacer',
    advices: {
      late: 'Ayúdalo a regularizar su pago',
      use: 'Ayúdalo a que entren sus alumnos',
      upgrade: 'Ofrécele un plan mayor',
      renew: 'Avísale de su renovación',
      trial: 'Termina su prueba: conversa antes',
      welcome: 'Dale la bienvenida',
    },
    data: 'Datos',
    owner: 'Responsable',
    nobody: 'Sin responsable',
    tags: 'Etiquetas',
    otherTag: 'Otra etiqueta',
    addTag: 'Agregar',
    since: (day: string) => `Cliente desde el ${day}.`,
    renews: (on: string, price: number, period: Period) =>
      `Renueva el ${plainDay(on)} por ${soles(String(price))}, ${period === 'YEAR' ? 'cada año' : period === 'MONTH' ? 'cada mes' : 'por ciclo'}.`,
    trialEnds: (on: string) => `Su prueba termina el ${plainDay(on)}.`,
    leave: 'Dar de baja',
    leaveAsk: (name: string) => `Dar de baja a ${name}`,
    leaveAbout: 'Nadie podrá entrar a su aula. Sus datos se conservan 90 días por si vuelve.',
    why: 'Motivo',
    whys: [
      'Precio',
      'No la usaban',
      'Se fue con otro proveedor',
      'Cerró la institución',
      'Faltaba una función',
      'Otro',
    ],
    detail: 'Detalle (opcional)',
    recover: 'Recuperar cliente',
    recoverAsk: (name: string) => `¿Recuperar a ${name}?`,
    recoverAbout: 'Su aula vuelve a abrir con todo lo que tenía.',
    recovered: 'Volvió a contratar',
    people: (name: string) => `Personas de ${name}`,
    administers: 'Administra el aula',
    noTickets: 'No escribió a Soporte.',
    toSupport: 'Ir a Soporte',
  },
  tagChoices: ['Referido', 'Con Moodle', 'Varias sedes', 'Paga anual', 'Provincia', 'Estratégico'],
  activity: {
    title: 'Registrar',
    kind: 'Qué fue',
    what: 'Qué pasó',
    save: 'Guardar',
    history: 'Historial',
    none: 'Todavía no hay actividad.',
  },
  mail: {
    title: (name: string) => `Escribir a ${name}`,
    template: 'Plantilla',
    to: 'Para',
    subject: 'Asunto',
    body: 'Mensaje',
    about: 'Queda en su historial. Si responde, te llega a ti.',
    send: 'Enviar correo',
    nobody: 'Todavía no hay a quién escribirle. Agrega un contacto con correo.',
    sent: 'Enviado. Quedó en su historial.',
    names: {
      welcome: 'Bienvenida',
      use: 'Poco uso',
      renew: 'Renovación',
      late: 'Pago vencido',
      upgrade: 'Cambio de plan',
    } satisfies Record<Template, string>,
  },
  task: {
    title: 'Tareas',
    add: 'Agregar',
    new: 'Tarea nueva',
    edit: 'Cambiar tarea',
    client: 'Cliente',
    choose: 'Elige un cliente',
    what: 'Qué harás',
    day: 'Día',
    time: 'Hora (opcional)',
    save: 'Guardar',
    none: 'Sin tareas. Agrega la próxima para no perder el contacto.',
    done: (title: string) => `Marcar como hecha: ${title}`,
    undone: (title: string) => `Marcar como pendiente: ${title}`,
    drop: (title: string) => `Quitar: ${title}`,
  },
  tasks: {
    title: 'Tareas y seguimiento',
    menu: 'Tareas',
    about: 'Lo que prometiste a cada prospecto y a cada cliente.',
    add: 'Agregar tarea',
    show: 'De quién',
    all: 'Todas',
    clients: 'Clientes',
    leads: 'Prospectos',
    client: 'Cliente',
    lead: 'Prospecto',
    late: 'Vencidas',
    today: 'Hoy',
    week: 'Próximos 7 días',
    after: 'Después',
    none: 'Nada pendiente.',
    done: 'Hechas hace poco',
    open: 'Abrir',
    openOf: (name: string) => `Abrir ${name}`,
  },
  renewals: {
    title: 'Renovaciones',
    about: 'Quién renueva, cuándo y por cuánto.',
    in30: 'En 30 días',
    amount: 'Por renovar',
    risk: 'De esos, en riesgo',
    trials: 'Pruebas que terminan',
    soon: 'Próximos 30 días',
    late: 'Ya vencieron',
    later: 'Más adelante',
    none: 'Ninguna.',
    kinds: {
      MONTH: 'Renovación mensual',
      YEAR: 'Renovación anual',
      CYCLE: 'Renovación de ciclo',
    } satisfies Record<Period, string>,
    trial: 'Termina su prueba',
    when: (on: string) => {
      const n = daysTo(on);
      return n < 0
        ? `venció hace ${s(-n, 'día', 'días')}`
        : n === 0
          ? 'hoy'
          : n === 1
            ? 'mañana'
            : `en ${String(n)} días`;
    },
    warn: 'Avisar',
    warnOf: (name: string) => `Avisar a ${name}`,
  },
  panel: {
    title: 'Panel',
    monthly: ['Ingreso mensual', 'De los planes al día'],
    paid: ['Cobrado', ''],
    clients: 'Instituciones',
    trials: (n: number) => `${String(n)} en prueba`,
    students: ['Alumnos', 'En todas'],
    deals: 'Ventas en curso',
    leads: (n: number) => s(n, 'prospecto', 'prospectos'),
    tickets: ['Consultas abiertas', 'De instituciones'],
    pending: 'Pendientes',
    pendings: {
      late: (n: number) => (n === 1 ? 'tarea vencida' : 'tareas vencidas'),
      waiting: (n: number) =>
        n === 1 ? 'consulta espera respuesta' : 'consultas esperan respuesta',
      overdue: (n: number) => (n === 1 ? 'plan con pago vencido' : 'planes con pago vencido'),
      trials: (n: number) => (n === 1 ? 'institución en prueba' : 'instituciones en prueba'),
      near: (n: number) =>
        n === 1 ? 'institución cerca de su límite' : 'instituciones cerca de su límite',
    },
    chart: 'Cobrado por planes',
    funnel: 'Embudo de ventas',
    plans: 'Instituciones por plan',
    use: 'Alumnos por institución',
    empty: 'Todavía no hay instituciones.',
    nothing: 'Elige una opción del menú para empezar.',
  },
  audit: {
    title: 'Auditoría',
    everyone: 'Todas las instituciones',
    about: 'Lo que hizo el equipo con las instituciones. Se guarda solo y nadie puede borrarlo.',
    search: 'Buscar por persona o institución',
    none: 'No hay nada que coincida.',
    when: 'Cuándo',
    who: 'Quién',
    where: 'Institución',
    what: 'Qué hizo',
    other: 'hizo un cambio',
    actions: {
      'plans.student_margin_changed': 'cambió el margen de alumnos de los planes',
      'institution.created': 'creó la institución',
      'institution.updated': 'cambió sus datos',
      'institution.suspended': 'la dio de baja',
      'institution.reactivated': 'la reactivó',
      'institution.administrator_invited': 'invitó a un administrador',
      'institution.administrator_phone_forgotten': 'quitó el teléfono de un administrador',
      'institution.plan_set': 'puso un plan',
      'institution.students_downloaded': 'descargó la lista de alumnos de un mes',
      'institution.plan_paid': 'registró un pago',
      'institution.plan_payment_voided': 'anuló un pago',
      'institution.plan_change_announced': 'anunció un cambio de límites',
      'institution.limit_granted': 'cambió un límite',
      'institution.limit_removed': 'quitó una excepción',
      'institution.credits_paid': 'confirmó créditos de IA',
      'institution.credits_rejected': 'cerró sin pago un pedido de créditos',
      'institution.credits_refunded': 'devolvió una compra de créditos',
      'institution.credits_gifted': 'regaló créditos de IA',
      'support.visit_asked': 'pidió ver el aula para ayudar',
      'support.saw': 'vio una pantalla del aula, con permiso',
      'support.closed': 'cerró una consulta',
    } as Record<string, string>,
  },
  status: 'Estado',
};

/** Lo que se le escribe según el caso, con sus datos ya puestos. */
export function letter(which: Template, c: KeptClient & { url: string }, to: string) {
  const hi = `Hola, ${to.split(' ')[0] ?? to}.`;
  const plan = c.plan?.name ?? '';
  const ends = c.plan?.ends_on ? plainDay(c.plan.ends_on) : null;
  const price = soles(String(c.plan?.price ?? 0));
  const all: Record<Template, [subject: string, body: string]> = {
    welcome: [
      'Te damos la bienvenida a NexoSkill',
      `El aula de ${c.name} ya está lista: ${c.url}\n\nEsta semana te llamo para ayudarte a subir a tus usuarios. ¿Qué día te acomoda?`,
    ],
    use: [
      '¿Te ayudamos a que entren más alumnos?',
      `Este mes entró el ${String(percentIn(c))} % de tus alumnos. Suele mejorar cuando reciben un recordatorio con el enlace y una primera actividad corta.\n\n¿Lo vemos en 15 minutos?`,
    ],
    renew: c.plan?.trial
      ? [
          'Tu prueba termina pronto',
          `La prueba de ${c.name} termina${ends ? ` el ${ends}` : ' pronto'}.\n\n¿Conversamos antes de esa fecha para que sigas sin interrupciones?`,
        ]
      : [
          'Tu plan se renueva pronto',
          `El plan ${plan} de ${c.name} se renueva${ends ? ` el ${ends}` : ' pronto'} por ${price}.\n\nSi necesitas cambiar algo, respóndeme antes de esa fecha.`,
        ],
    late: [
      'Tenemos un pago pendiente',
      `El plan ${plan} de ${c.name}${ends ? ` venció el ${ends}` : ' está vencido'} y todavía no vemos el pago.\n\nPuedes registrarlo en tu aula, en Plan y consumo. Si hubo un problema, cuéntame.`,
    ],
    upgrade: [
      'Estás cerca del límite de alumnos',
      `Este mes entraron ${String(c.students.used)} alumnos${c.students.limit === null ? '' : `, y tu plan trae ${String(c.students.limit)}`}. Con un plan mayor pueden entrar más.\n\n¿Quieres que lo conversemos?`,
    ],
  };
  const [subject, body] = all[which];
  return { subject, body: `${hi}\n\n${body}` };
}
