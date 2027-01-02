import type { Counts } from '../agenda/api';
import { when } from '../dates';
import type { PendingWork } from './api';

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

export const texts = {
  hello: (name: string) => `Hola, ${name}`,
  waitingTitle: 'Falta un paso de la institución',
  waiting:
    'Tu cuenta ya funciona. La institución todavía tiene que confirmar de quién eres familia: te avisaremos apenas lo haga.',
  nobody:
    'La institución todavía no agregó a ningún alumno en tu cuenta. Escríbele para que lo haga.',
  oneMore: (n: number) =>
    n === 1
      ? 'La institución tiene un alumno más por confirmar en tu cuenta.'
      : `La institución tiene ${String(n)} alumnos más por confirmar en tu cuenta.`,
  pick: 'A quién quieres ver',
  about: { MADRE: 'Eres su madre', PADRE: 'Eres su padre', TUTOR: 'Tienes su tutoría' },
  home: {
    attendance: 'Asistencia',
    attendanceNone: 'Sin listas todavía',
    pending: 'Por entregar',
    pendingCount: (n: number) => (n === 0 ? 'Nada' : String(n)),
    pendingDetail: (late: number) =>
      late === 0 ? 'Dentro del plazo' : plural(late, 'fuera de plazo', 'fuera de plazo'),
    upToDate: 'Está al día',
    progress: 'Avance',
    progressDetail: (n: number) => `En ${plural(n, 'curso', 'cursos')}`,
    next: 'Lo que tiene por entregar',
    all: 'Ver todo',
    talk: 'Habla con la institución',
    noTalk: 'Todavía no hay mensajes.',
    you: 'Tú:',
    write: 'Escribir',
    read: 'Leer y responder',
  },
  attended: (c: Counts) =>
    c.percent === null
      ? 'Sus faltas están justificadas.'
      : `Asistió a ${String(c.PRESENT + c.LATE)} de ${plural(c.PRESENT + c.LATE + c.ABSENT, 'clase', 'clases')}`,
  progress: {
    title: 'Notas y avances',
    empty: 'Todavía no está en ningún curso.',
    finished: (n: number, total: number) =>
      total === 0 ? 'Sin actividades obligatorias' : `Terminó ${String(n)} de ${String(total)}`,
    done: 'Lo que hizo en el curso',
    isDone: 'Terminado',
    notDone: 'Sin terminar',
    optional: 'opcional',
    marks: 'Sus notas',
    noMarks: 'Este curso no lleva notas.',
  },
  attendance: {
    title: 'Asistencia',
    empty: 'Todavía no pasaron lista en sus cursos.',
    byCourse: 'Por curso',
    days: 'Día por día',
    more: 'Ver días anteriores',
    excuse: 'Justificar',
    excuseTitle: (day: string) => `Justificar la falta del ${day}`,
    excuseHint: 'Lo lee su docente, que decide si la falta queda justificada.',
    reason: 'Motivo',
    send: 'Enviar',
    cancel: 'Cancelar',
    sent: (reason: string) => `Mandaste el motivo: ${reason}. Falta que su docente responda.`,
    rejected: 'Su docente no aceptó el motivo.',
    news: (name: string) => `Avisarme cuando ${name} llega o falta`,
    newsHint: 'Vale solo para ti y para este alumno. Los demás avisos te siguen llegando.',
  },
  work: {
    title: 'Tareas',
    detail: 'Desde aquí solo miras. La entrega la hace el alumno con su cuenta.',
    empty: 'Está al día: no tiene nada por entregar.',
    closed: 'Cerró sin que lo terminara',
    at: (w: PendingWork) =>
      w.at === null
        ? 'Sin fecha'
        : w.state === 'OPEN'
          ? `Hasta el ${when(w.at)}`
          : w.state === 'LATE'
            ? `Venció el ${when(w.at)}`
            : `Cerró el ${when(w.at)}`,
  },
  photos: {
    title: 'Fotos de sus tareas',
    detail: (name: string) =>
      `Toma una foto de lo que hizo ${name} en casa y envíasela a su maestra. Solo la ve ella.`,
    empty: 'Su maestra todavía no dejó tareas.',
    send: 'Enviar una foto',
    another: 'Enviar otra foto',
    sending: 'Enviando la foto…',
    state: {
      PENDING: 'Por hacer',
      SENT: 'Ya la hizo',
      REVIEWED: 'La maestra ya la revisó',
    },
    count: (n: number) =>
      n === 0 ? 'Sin fotos' : n === 1 ? '1 foto enviada' : `${String(n)} fotos enviadas`,
  },
  play: {
    title: 'Jugar en casa',
    asked: 'Lo que pidió su maestra',
    nothing: 'Hoy no hay juegos pendientes. Puede jugar los que quiera.',
    until: (day: string) => `Hasta el ${day}`,
    done: 'Hecho',
    pending: 'Pendiente',
    open: (name: string) => `Abrir el espacio de ${name}`,
    openDetail: (name: string) =>
      `Tu cuenta se cierra en este equipo y queda solo el espacio de ${name}. Para volver a la parte de la familia tendrás que escribir tu contraseña.`,
    openYes: 'Sí, abrir',
    back: 'Volver',
    limit: 'Tiempo máximo por día',
    limitDetail:
      'Al llegar al límite, el juego se despide y se cierra. Cuenta también lo que juega en el aula.',
    limitFailed: 'No se guardó. Prueba otra vez.',
    minutes: (n: number) => `${String(n)} min`,
    played: (n: number) => (n === 1 ? 'Hoy jugó 1 minuto.' : `Hoy jugó ${String(n)} minutos.`),
    closed: 'Su institución no tiene abierta la entrada desde la cuenta de la familia.',
    devices: 'Equipos que lo recuerdan',
    devicesDetail: (name: string) =>
      `Quien use uno de estos equipos entra al espacio de ${name} con un toque.`,
    since: (day: string) => `Desde el ${day}`,
    last: (when: string) => `Se usó ${when}`,
    unused: 'Todavía no se usó',
    forget: 'Olvidar',
    forgetFailed: 'No se pudo olvidar. Prueba otra vez.',
    safe: 'En el espacio del niño no hay compras, publicidad, chat ni enlaces.',
  },
};
