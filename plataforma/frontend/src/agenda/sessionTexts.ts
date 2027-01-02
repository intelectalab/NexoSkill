import { ended, hour } from '../dates';
import type { Session, SessionMode } from './sessions';

/** «19:00» como se dice: «7:00 p. m.». */
export const clock = (time: string) => hour(`2000-01-01T${time}:00`);

export const sessionTexts = {
  plan: 'Programar una sesión',
  coming: 'Sesiones programadas',
  all: (n: number) => `Ver las ${String(n)} sesiones`,
  hours: (s: Pick<Session, 'start' | 'end'>) => `de ${clock(s.start)} a ${clock(s.end)}`,
  /** Lo que va a pasar, en una frase, para no tener que abrir nada. */
  summary: (s: Pick<Session, 'start' | 'end' | 'late'>) =>
    `${ended(`Se puede marcar de ${clock(s.start)} a ${clock(s.end)}`)} ${
      s.late ? ended(`Desde las ${clock(s.late)} cuenta como tarde`) : 'Nadie queda como tarde.'
    }`,
  states: { SOON: 'Programada', OPEN: 'Abierta ahora', ENDED: 'Cerrada' } satisfies Record<
    Session['state'],
    string
  >,
  how: '¿Cómo se marca?',
  modes: {
    ROOM: [
      'Con un código en el salón',
      'Muestras un código en la pantalla y cada alumno lo escribe en su teléfono.',
    ],
    OPEN: ['Cada alumno toca un botón', 'Desde donde esté. Después tú lo revisas.'],
    CARNET: ['Con su carné', 'Alguien del personal escanea el carné de cada alumno.'],
    LIVE: ['Sola, en la clase en vivo', 'Queda marcado quien entra a la clase desde aquí.'],
    TEACHER: ['Yo paso lista', 'Como siempre: tú marcas a cada alumno.'],
  } satisfies Record<SessionMode, [string, string]>,
  day: 'Día',
  dayFixed: 'Ya hay alumnos marcados: puedes cambiar la hora, pero no el día.',
  live: 'Clase en vivo',
  liveHint: 'El día y la hora son los de la clase. Si la cambias, la lista se mueve con ella.',
  start: 'Se puede marcar desde',
  end: 'Hasta',
  late: 'Es tarde desde',
  lateHint: 'Vacío: nadie queda como tarde.',
  weeks: '¿Cuántas semanas seguidas?',
  weeksHint: '1 es solo ese día. Con 4 se crean cuatro, una por semana.',
  title: 'Tema o nota',
  titleHint: 'Puedes dejarlo vacío.',
  save: 'Guardar cambios',
  cancel: 'Cancelar',
  remove: 'Quitar sesión',
  removeDetail: 'Se quita este día, con la asistencia que ya tenga. No se puede recuperar.',
  change: 'Cambiar',
  changeHours: 'Cambiar el día o la hora',
  who: 'Ver quién marcó',
  show: 'Mostrar el código',
  of: (action: string, name: string) => `${action}: ${name}`,
  closedNote:
    'Ya cerró: quien no marcó quedó con falta. Si alguien sí vino, cámbialo aquí y guarda.',
  nobody: 'Nadie marcó, así que no se puso ninguna falta. Si hubo clase, pasa la lista aquí.',
  openNote: 'Todavía se puede marcar. Quien no marque quedará con falta cuando cierre.',
  noMarks: 'Nadie marcó',
  screen: {
    how: 'Entra a tu aula virtual, toca «Marcar mi asistencia» y escribe este código:',
    code: (code: string) => `Código: ${code.split('').join(' ')}`,
    changes: 'Cambia solo cada 30 segundos.',
    marked: (n: number, total: number) => `${String(n)} de ${String(total)} ya marcaron`,
    soon: (s: Session) => ended(`El código sale a las ${clock(s.start)}`),
    ended: 'Ya pasó la hora de marcar.',
    offline: 'Sin conexión. Seguimos intentando.',
    close: 'Cerrar',
  },
  mine: {
    button: 'Marcar mi asistencia',
    until: (time: string) => ended(`Hasta las ${clock(time)}`),
    code: 'Código que se ve en el salón',
    done: {
      PRESENT: 'Listo: tu asistencia quedó marcada.',
      LATE: 'Listo: quedaste marcado como tarde.',
    } as Record<string, string>,
    already: 'Tu docente ya había marcado tu asistencia.',
  },
};
