import type { BlockId } from './api';

type Pair = [string, string];
interface Figures {
  label: string;
  queue: Pair;
  courses: Pair;
  students: (n: number) => string;
  risk: Pair;
  classes: Pair;
  questions: Pair;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const texts = {
  greeting: (hour: number) =>
    hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches',
  clear: 'Todo está al día.',
  /** Antes y después del número, que va en negrita. */
  waiting: (n: number) => ['Tienes', plural(n, 'pendiente.', 'pendientes.')] as const,
  period: 'Periodo de las cifras',
  periods: { 7: '7 días', 30: '30 días', 90: '90 días', 180: '6 meses' },
  customize: 'Personalizar',
  done: 'Listo',
  arrange: 'Elige qué ver y en qué orden',
  up: (name: string) => `Subir ${name}`,
  down: (name: string) => `Bajar ${name}`,
  reset: 'Volver al orden original',
  figures: {
    label: 'Resumen',
    queue: ['Por calificar', 'Respuestas y tareas'],
    courses: ['Mis cursos', 'En los que enseñas'],
    students: (n: number) => `${String(n)} ${plural(n, 'alumno', 'alumnos')}`,
    risk: ['En riesgo', 'Con dos alertas o más'],
    classes: ['Clases próximas', 'En los próximos 30 días'],
    questions: ['Preguntas propias', 'En tu banco'],
  } satisfies Figures,
  blocks: {
    pending: 'Pendientes',
    courses: 'Cursos',
    soon: 'Próximos 7 días',
    help: 'Alumnos que necesitan ayuda',
    visits: 'Cuándo entran',
    news: 'Anuncios',
    shortcuts: 'Atajos',
    income: 'Ingresos',
    enrollments: 'Matrículas nuevas',
    products: 'Cursos más elegidos',
    subscribers: 'Suscriptores por plan',
    methods: 'Cómo pagan',
    tickets: 'Últimas consultas',
    teachers: 'Docentes',
    activity: 'Movimientos recientes',
    plan: 'Tu plan',
    rooms: 'Aulas',
    support: 'Necesitan acompañamiento',
  } satisfies Record<BlockId, string>,
  pending: {
    answers: (n: number) => plural(n, 'respuesta abierta sin nota', 'respuestas abiertas sin nota'),
    tasks: (n: number) =>
      plural(n, 'tarea entregada espera nota', 'tareas entregadas esperan nota'),
    forums: (n: number) =>
      plural(n, 'participación en un foro espera nota', 'participaciones en foros esperan nota'),
    risk: (n: number) =>
      plural(n, 'alumno necesita acompañamiento', 'alumnos necesitan acompañamiento'),
    payments: (n: number) =>
      plural(n, 'pago espera tu confirmación', 'pagos esperan tu confirmación'),
    late: (n: number) => plural(n, 'cuota vencida', 'cuotas vencidas'),
    complaints: (n: number) => plural(n, 'reclamo sin responder', 'reclamos sin responder'),
    tickets: (n: number) => plural(n, 'consulta espera respuesta', 'consultas esperan respuesta'),
    invited: (n: number) =>
      plural(n, 'persona invitada aún no entra', 'personas invitadas aún no entran'),
    none: 'Nada pendiente por ahora.',
  },
  courses: {
    course: 'Curso',
    students: 'Inscritos',
    progress: 'Avance',
    passing: 'Aprueban',
    open: 'Abrir',
    draft: 'Borrador',
    of: (n: number, all: number) => `${String(n)} de ${String(all)}`,
    noGrades: 'Sin notas todavía',
    empty: 'Todavía no dictas ningún curso.',
    emptyOffice: 'Todavía no hay ningún curso.',
    all: (n: number) => `Ver los ${String(n)} cursos`,
  },
  of: (n: number) => `de ${String(n)}`,
  office: {
    income: 'Ingresos',
    owed: ['Por cobrar vencido', 'Cuotas pasadas de fecha'],
    paying: ['Suscriptores que pagan', 'Con su mes al día'],
    monthly: ['Ingreso mensual fijo', 'Si todos renuevan'],
    late: ['Renovación vencida', 'Conviene escribirles'],
    confirm: ['Pagos por confirmar', 'Yape, transferencia y otros'],
    enrollments: 'Matrículas nuevas',
    active: ['Alumnos activos', ''],
    entered: (days: string) => `Entraron en ${days}`,
    progress: ['Avance promedio', ''],
    published: (n: number) => `${String(n)} ${plural(n, 'curso publicado', 'cursos publicados')}`,
    tickets: ['Consultas abiertas', ''],
    answered: (minutes: number | null) =>
      minutes === null
        ? 'Sin respuestas todavía'
        : `Respuesta media: ${
            minutes < 60
              ? `${String(minutes)} min`
              : minutes < 48 * 60
                ? `${String(Math.round(minutes / 60))} h`
                : `${String(Math.round(minutes / 1440))} días`
          }`,
  } satisfies Record<string, string | Pair | ((...args: never[]) => string)>,
  chart: {
    now: 'Este periodo',
    before: 'Periodo anterior',
    table: 'Ver tabla',
    chart: 'Ver gráfica',
    from: 'Desde el',
    total: 'Total',
    up: 'más que en el periodo anterior',
    down: 'menos que en el periodo anterior',
    same: 'Igual que antes',
    noBefore: 'Antes no hubo',
    empty: 'Sin movimiento en estos días ni en los anteriores.',
    describe: (name: string, now: string, before: string) =>
      `${name}: ${now} en este periodo y ${before} en el anterior.`,
  },
  none: {
    products: 'Todavía no se vendió nada en estos días.',
    methods: 'Todavía no hay pagos en estos días.',
    subscribers: 'Nadie tiene un plan todavía.',
    tickets: 'Nadie ha escrito todavía.',
    teachers: 'Todavía no hay docentes.',
    activity: 'Todavía no hay movimientos.',
  },
  ticket: {
    OPEN: 'Espera respuesta',
    IN_PROGRESS: 'En proceso',
    WAITING: 'Respondida',
    SOLVED: 'Resuelta',
    CLOSED: 'Cerrada',
  },
  teacher: (courses: number, seen: string | null) =>
    `${String(courses)} ${plural(courses, 'curso', 'cursos')} · ${seen === null ? 'nunca entró' : `entró ${seen}`}`,
  soon: 'Nada programado.',
  help: {
    none: 'Nadie está en riesgo por ahora.',
    away: (days: number | null) =>
      days === null ? 'nunca entró' : `${String(days)} ${plural(days, 'día', 'días')} sin entrar`,
    BEHIND: 'avance bajo',
    FAILING: 'promedio desaprobado',
    remind: 'Avisar',
    reminded: 'Avisado',
  },
  visits: {
    days: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'],
    fullDays: [
      'los lunes',
      'los martes',
      'los miércoles',
      'los jueves',
      'los viernes',
      'los sábados',
      'los domingos',
    ],
    empty: 'Se verá cuando tus alumnos entren.',
    cell: (day: string, from: number, n: number) =>
      `${day} de ${String(from)} a ${String(from + 2)} h: ${String(n)} ${plural(n, 'entrada', 'entradas')}`,
    peak: (day: string, from: number) =>
      `Entradas por día y hora. Entran más ${day} de ${String(from)} a ${String(from + 2)} h.`,
    note: (from: number) =>
      `Más intenso, más entradas. El mejor momento para avisar es antes de las ${clock(from)}`,
    night: (n: number) =>
      `De 11 p. m. a 7 a. m. hubo ${String(n)} ${plural(n, 'entrada', 'entradas')}.`,
  },
  news: { none: 'Sin anuncios.', all: 'Todos' },
  garden: {
    todo: 'Por hacer hoy',
    children: 'Niños hoy',
    unmarked: (n: number, all: number) =>
      all === 0
        ? 'Aún no hay niños'
        : n === 0
          ? 'Asistencia completa'
          : `${String(n)} sin registrar`,
    unanswered: 'Mensajes sin responder',
    ofFamilies: 'De las familias',
    missing: 'Confirmaciones que faltan',
    inAnnouncements: (n: number) =>
      n === 0
        ? 'Ningún comunicado espera'
        : `En ${String(n)} ${plural(n, 'comunicado', 'comunicados')}`,
    games: 'Juegos terminados',
    assigned: (n: number) => `${String(n)} ${plural(n, 'asignado', 'asignados')}`,
    attendance: 'Registrar la asistencia',
    agenda: 'Enviar la agenda del día',
    answer: 'Responder a las familias',
    remind: 'Recordar comunicados',
    none: 'Todo listo por hoy.',
    came: (n: number, all: number) => `${String(n)} de ${String(all)} hoy`,
    noTeacher: 'Sin maestra todavía',
    noRooms: 'Todavía no hay aulas con niños.',
    noHelp: 'Todos están en proceso o logrado.',
    more: (n: number) => `Y ${String(n)} más.`,
  },
};

function clock(hour: number): string {
  return hour < 12 ? `${String(hour)} a. m.` : `${String(hour === 12 ? 12 : hour - 12)} p. m.`;
}
