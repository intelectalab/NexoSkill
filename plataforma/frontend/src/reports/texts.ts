import type { Filter } from './api';

const students = (n: number) => (n === 1 ? '1 alumno' : `${String(n)} alumnos`);

export const texts = {
  students,
  followUp: {
    title: 'Avance de los alumnos',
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
    remind: 'Recordarle',
    reminded: 'Avisado',
    remindAll: 'Recordarles a todos',
    remindAllTitle: (n: number) =>
      n === 1 ? '¿Recordarle a 1 alumno?' : `¿Recordarles a ${String(n)} alumnos?`,
    remindAllDetail:
      'A cada quien le llega un aviso y un correo para que siga con su curso. A quien ya se le avisó esta semana no se le repite.',
    remindAllAction: 'Recordarles',
    remindedAll: (n: number) =>
      n === 0
        ? 'A todos ya se les avisó esta semana.'
        : n === 1
          ? 'Se le avisó a 1 alumno.'
          : `Se les avisó a ${String(n)} alumnos.`,
    remindIn: (name: string, course: string) => `Recordarle a ${name} que siga con «${course}»`,
    download: 'Descargar para Excel',
    downloading: 'Preparando…',
    file: 'avance-y-riesgo.csv',
    head: [
      'Alumno',
      'Correo o código',
      'Última visita',
      'Curso',
      'Avance (%)',
      'Promedio',
      'Por qué',
    ],
    why: { AWAY: 'No entra', BEHIND: 'Avance bajo', FAILING: 'Promedio desaprobado' },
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
    download: 'Descargar para Excel',
    file: 'avance-del-curso.csv',
    head: ['Módulo', 'Elemento', 'Obligatorio', 'Lo terminaron', 'De cuántos', 'Avance (%)'],
    yes: 'Sí',
    no: 'No',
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
  grid: {
    title: 'Alumno por alumno',
    detail: 'Qué terminó cada quien y qué le falta.',
    student: 'Alumno',
    total: 'Terminó',
    finished: 'Lo terminaron',
    file: 'finalizacion-del-curso.csv',
    states: { done: 'Terminado', missing: 'Le falta', skips: 'No le toca' },
  },
  close: 'Cerrar',
};
