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
  period: 'Periodo de «Cuándo entran»',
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
  } satisfies Record<BlockId, string>,
  pending: {
    answers: (n: number) => plural(n, 'respuesta abierta sin nota', 'respuestas abiertas sin nota'),
    tasks: (n: number) =>
      plural(n, 'tarea entregada espera nota', 'tareas entregadas esperan nota'),
    risk: (n: number) =>
      plural(n, 'alumno necesita acompañamiento', 'alumnos necesitan acompañamiento'),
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
  },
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
};

function clock(hour: number): string {
  return hour < 12 ? `${String(hour)} a. m.` : `${String(hour === 12 ? 12 : hour - 12)} p. m.`;
}
