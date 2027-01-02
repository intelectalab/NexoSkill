import type { Mark } from '../agenda/api';

const students = (n: number) => (n === 1 ? '1 alumno' : `${String(n)} alumnos`);

export const texts = {
  percent: (n: number | null) => (n === null ? '—' : `${String(n)} %`),
  table: {
    title: 'Por alumno y por sesión',
    detail:
      'Llegar tarde cuenta como asistir. Una falta justificada no baja el porcentaje. Una sesión que todavía está abierta no entra.',
    student: 'Alumno',
    share: 'Asistencia',
    grade: 'Nota de hoy',
    whole: 'Todo el curso',
    noMark: 'Sin marca',
    none: 'Sin listas todavía',
    empty: 'Aquí verás a cada alumno en cada sesión cuando pases la primera lista.',
    /** Como en el registro de papel: una letra por casilla. */
    letters: { PRESENT: 'A', LATE: 'T', ABSENT: 'F', EXCUSED: 'J' } satisfies Record<Mark, string>,
  },
  standing: {
    share: (n: number) => `Asiste al ${String(n)} %`,
    grade: (shown: string) => `Nota de hoy: ${shown}`,
  },
  page: {
    title: 'Asistencia',
    detail: 'Quién está faltando, y cómo va cada curso. Sale de las listas que pasan los docentes.',
    figures: {
      percent: 'Asistencia',
      sessions: 'Sesiones con lista',
      low: (below: string) => `Por debajo de ${below} %`,
    },
    views: { low: 'Quién falta más', courses: 'Por curso', teachers: 'Por docente' },
    from: 'Desde',
    to: 'Hasta',
    course: 'Curso',
    allCourses: 'Todos los cursos',
    teacher: 'Docente',
    allTeachers: 'Todos los docentes',
    below: 'Mostrar a quien asiste menos de (%)',
    months: 'Excel por mes (UGEL)',
    count: {
      low: (n: number) => `${students(n)} por debajo`,
      courses: (n: number) => (n === 1 ? '1 curso' : `${String(n)} cursos`),
      teachers: (n: number) => (n === 1 ? '1 docente' : `${String(n)} docentes`),
    },
    empty: {
      low: 'Nadie está por debajo de ese porcentaje. Bien.',
      courses: 'Ningún curso con lo que elegiste.',
      teachers: 'Ningún docente con lo que elegiste.',
    },
    noLists:
      'Todavía no se pasó lista en lo que elegiste. Se pasa dentro de cada curso, en «Asistencia».',
    columns: {
      student: 'Alumno',
      course: 'Curso',
      teacher: 'Docente',
      teachers: 'Docentes',
      courses: 'Cursos',
      sessions: 'Sesiones',
      percent: 'Asistencia',
      absent: 'Faltas',
      late: 'Tardes',
      excused: 'Justificadas',
      low: 'Por debajo',
    },
    noList: 'Sin lista',
  },
};
