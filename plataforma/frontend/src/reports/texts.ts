import type { Filter } from './api';

const students = (n: number) => (n === 1 ? '1 alumno' : `${String(n)} alumnos`);

export const texts = {
  students,
  followUp: {
    title: 'Avance y riesgo',
    mine: 'Mis alumnos',
    detail:
      'A quién llamar primero, según lo que ya pasó en la plataforma. No adivina cómo le irá a nadie.',
    filters: (days: number, progress: number): Record<Filter, string> => ({
      ALL: 'Todos',
      CALL: 'A quién llamar',
      AWAY: `Más de ${String(days)} días sin entrar`,
      BEHIND: `Avance menor de ${String(progress)} %`,
      FAILING: 'Promedio desaprobado',
    }),
    person: 'Ficha',
    course: 'Curso',
    allCourses: 'Todos los cursos',
    noCourses: 'Todavía no hay cursos publicados con alumnos.',
    byCourse: 'Por curso',
    call: (n: number) => (n === 0 ? 'Nadie por llamar' : `${String(n)} por llamar`),
    average: (n: number) => `Avance promedio: ${String(n)} %`,
    emptyFilter: 'Nadie en esta situación. Bien.',
    empty: 'Todavía no hay alumnos.',
    never: 'Nunca entró',
    today: 'Entró hoy',
    away: (n: number) => (n === 1 ? 'Entró ayer' : `Hace ${String(n)} días que no entra`),
    progress: (n: number) => `${String(n)} % de avance`,
    final: (g: string) => `Promedio ${g}`,
    noFinal: 'Sin notas todavía',
    write: 'Escribirle',
    grace: (days: number) =>
      `A quien se matriculó hace menos de ${String(days)} días todavía no se le cuenta.`,
    page: (n: number, total: number) => `Página ${String(n)} de ${String(total)}`,
    previous: 'Anterior',
    next: 'Siguiente',
  },
  reports: {
    title: 'Avance del curso',
    empty: 'Todavía no dictas ningún curso.',
  },
  report: {
    title: 'Hasta dónde llega el grupo',
    detail: 'Cuántos terminaron cada cosa, en el orden del curso. Toca una para ver quiénes.',
    unpublished: 'Publica el curso para ver su informe.',
    noStudents: 'Este curso todavía no tiene alumnos.',
    noItems: 'Este curso todavía no tiene contenido.',
    done: (n: number, total: number) => `${String(n)} de ${String(total)}`,
    drop: (n: number) =>
      n === 1 ? 'Aquí se queda 1 alumno' : `Aquí se quedan ${String(n)} alumnos`,
    optional: 'Optativo',
    finished: 'Terminaron',
    missing: 'Todavía no',
    nobody: 'Nadie',
    people: 'A quién llamar',
  },
  close: 'Cerrar',
};
