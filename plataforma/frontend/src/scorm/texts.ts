import type { PlayStatus, Policy } from './api';

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

export const texts = {
  loading: 'Abriendo…',
  retry: 'Volver a intentar',
  minutes: (seconds: number) =>
    seconds < 60 ? 'menos de 1 min' : `${String(Math.round(seconds / 60))} min`,
  form: {
    drop: 'Elige el paquete .zip',
    hint: 'SCORM 1.2 o 2004. Leemos su manifiesto antes de aceptarlo.',
    another: 'Cambiar el paquete',
    anotherHint: 'Quien ya empezó termina con el anterior.',
    sending: (percent: number) => `Subiendo… ${String(percent)} %`,
    checking: 'Revisando el paquete…',
    checkingNote:
      'Tarda según su tamaño. Puedes seguir llenando el formulario y guardarlo mientras tanto.',
    kind: (version: string) => `SCORM ${version}`,
    mastery: (n: number) => `Se aprueba con ${String(n)} %`,
    lessons: (n: number) =>
      `Trae ${String(n)} lecciones. Por ahora se abre solo la primera: si las necesitas todas, sube un paquete por lección.`,
    look: 'Abrirlo',
    text: 'Indicaciones (opcional)',
    textHint: 'Qué va a encontrar y qué necesita, como audífonos.',
    attempts: 'Intentos',
    attemptsHint: 'De 1 a 10. Vacío, sin límite.',
    policy: 'Qué nota cuenta',
    policies: {
      BEST: 'La de su mejor intento',
      LAST: 'La de su último intento',
      NONE: 'Ninguna: es solo para aprender',
    } satisfies Record<Policy, string>,
    weight: 'Peso en la nota',
    weightHint: 'Se reparte entre todas. Lo ves completo en «Evaluaciones».',
    warning:
      'La nota la calcula el paquete en la computadora del alumno. Para un examen con nota, usa el Cuestionario.',
    wait: 'Sube el paquete para verlo aquí.',
  },
  play: {
    start: 'Empezar',
    resume: 'Seguir donde lo dejaste',
    another: 'Empezar otro intento',
    look: 'Volver a verlo',
    note: 'Tu avance se guarda solo. Si sales, después sigues donde lo dejaste.',
    closed: 'Ya cerró: puedes verlo, pero lo que hagas no se guarda.',
    closedNew: 'Ya cerró: no se puede empezar.',
    attempts: (left: number, max: number) =>
      max === 1
        ? left === 1
          ? 'Un solo intento.'
          : 'Ya usaste tu intento.'
        : `${left === 1 ? 'Te queda' : 'Te quedan'} ${String(left)} de ${String(max)} intentos.`,
    midway: 'Lo dejaste a medias.',
    noLimit: 'Puedes repetirlo las veces que quieras.',
    policies: {
      BEST: 'Vale tu mejor intento.',
      LAST: 'Vale tu último intento.',
      NONE: 'Sin nota.',
    },
    mine: 'Tus intentos',
    attempt: (n: number) => `Intento ${String(n)}`,
    leave: 'Salir',
    leaving: 'Guardando…',
    big: 'Pantalla completa',
    small: 'Reducir',
    saved: 'Guardado',
    unsaved: 'Sin guardar: no hay conexión. Seguimos intentando.',
    looking: 'Solo lo estás viendo: nada se guarda.',
    slow: 'Está tardando en abrir. Revisa tu conexión o vuelve a intentar.',
  },
  status: {
    STARTED: 'Empezado',
    INCOMPLETE: 'Por la mitad',
    COMPLETED: 'Completado',
    PASSED: 'Aprobado',
    FAILED: 'No aprobado',
  } satisfies Record<PlayStatus, string>,
  results: {
    title: 'Cómo le va a cada alumno',
    empty: 'Todavía no hay alumnos en este curso.',
    columns: ['Alumno', 'Estado', 'Puntaje', 'Tiempo', 'Intentos', 'Última vez'],
    none: 'Sin empezar',
    count: (done: number, total: number) =>
      `${String(done)} de ${plural(total, 'alumno terminó', 'alumnos terminaron')}`,
    look: 'Abrir el paquete',
  },
};
