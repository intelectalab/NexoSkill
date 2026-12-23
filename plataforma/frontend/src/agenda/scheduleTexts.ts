const blocks = (n: number) => (n === 1 ? '1 bloque' : `${String(n)} bloques`);

export const texts = {
  days: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'],
  mine: 'Mi horario',
  all: 'Horarios',
  child: 'Horario',
  link: 'Ver el horario de la semana',
  links: 'Ver los horarios de la semana',
  calendar: 'Calendario',
  detail: 'Se repite cada semana. Tus alumnos y sus familias ven lo de sus cursos.',
  adminDetail: 'Se repite cada semana. Los alumnos y sus familias ven lo de sus cursos.',
  teacher: 'Docente',
  noTeachers: 'Todavía no hay docentes.',
  hours: (minutes: number) => {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    const parts = [
      h > 0 && (h === 1 ? '1 hora' : `${String(h)} horas`),
      m > 0 && `${String(m)} minutos`,
    ].filter(Boolean);
    return parts.length === 0 ? 'Sin horas todavía' : `${parts.join(' y ')} por semana`;
  },
  empty: 'Todavía no hay nada en el horario.',
  free: 'Libre',
  add: 'Agregar un bloque',
  addOn: (day: string) => `Agregar el ${day.toLowerCase()}`,
  edit: 'Cambiar el bloque',
  what: 'Qué es',
  other: 'Otra cosa, sin curso',
  name: 'Nombre',
  nameHint: 'Por ejemplo, «Reunión de tutores». Solo lo ve quien trabaja en la institución.',
  day: 'Día',
  starts: 'Empieza',
  ends: 'Termina',
  campus: 'Sede',
  noCampus: 'Sin sede',
  room: 'Aula (opcional)',
  save: 'Guardar',
  cancel: 'Cancelar',
  remove: 'Quitar',
  removeTitle: (name: string) => `Quitar «${name}»`,
  removeDetail: 'Desaparece del horario de todas las semanas.',
  range: (from: string, to: string) => `${from} a ${to}`,
  today: { mine: 'Hoy te toca', child: 'Hoy le toca', more: 'Ver la semana' },
  campuses: {
    title: 'Sedes',
    detail: 'Los locales de la institución. Se eligen al armar los horarios.',
    add: 'Agregar una sede',
    edit: 'Cambiar la sede',
    change: 'Cambiar',
    empty: 'Todavía no hay sedes. Si la institución tiene un solo local, no hacen falta.',
    name: 'Nombre',
    address: 'Dirección',
    manager: 'Responsable',
    nobody: 'Nadie todavía',
    capacity: 'Cuántas personas entran',
    optional: 'Puedes dejarlo vacío.',
    open: 'Está abierta',
    closed: 'Cerrada',
    holds: (n: number) => `Entran ${String(n)} personas`,
    uses: (n: number) => (n === 0 ? 'Sin horarios' : `En ${blocks(n)} de horario`),
    removeTitle: (name: string) => `Quitar ${name}`,
    removeDetail: (n: number) =>
      n === 0
        ? 'No está en ningún horario.'
        : `Está en ${blocks(n)} de horario, que se quedan sin sede. Si es por un tiempo, mejor márcala como cerrada.`,
  },
};
