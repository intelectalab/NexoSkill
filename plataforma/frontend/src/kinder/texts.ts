import { when } from '../dates';
import type { Area, AreaLevel, Ate, Mood } from './api';

export const texts = {
  ate: { ALL: 'Todo', SOME: 'Poco', NONE: 'Nada' } satisfies Record<Ate, string>,
  rested: { yes: 'Durmió', no: 'No durmió' },
  mood: { HAPPY: 'Feliz', CALM: 'Tranquilo', TIRED: 'Cansado' } satisfies Record<Mood, string>,
  labels: { ate: 'Comió', rested: 'Descanso', mood: 'Ánimo' },
  areas: {
    PERSONAL: 'Personal social',
    MOTOR: 'Psicomotriz',
    LANGUAGE: 'Comunicación',
    MATH: 'Matemática',
    SCIENCE: 'Ciencia y tecnología',
  } satisfies Record<Area, string>,
  levels: {
    START: 'En inicio',
    PROCESS: 'En proceso',
    ACHIEVED: 'Logrado',
  } satisfies Record<AreaLevel, string>,
  noLevel: 'Sin marcar',
  day: {
    detail: 'Todos empiezan en Todo, Durmió y Feliz: marca solo lo que cambie.',
    day: 'Día',
    note: (name: string) => `Nota para la familia de ${name}`,
    absent: (n: number) =>
      n === 1
        ? 'Un niño faltó: no lleva agenda.'
        : `${String(n)} niños faltaron: no llevan agenda.`,
    empty: 'Ese día no hay niños en la lista.',
    save: 'Guardar',
    send: 'Enviar a las familias',
    saved: 'Guardado. Las familias todavía no lo ven.',
    sentNow: 'Enviada. Las familias ya pueden verla.',
    changed: 'Guardado. Las familias ya ven el cambio.',
    sent: (iso: string) =>
      `Enviada a las familias el ${when(iso).replace(/\.$/, '')}. Si cambias algo, lo ven al guardar.`,
  },
  assess: {
    detail: 'En kinder no hay notas: se describe qué logra cada niño. La familia lo ve al guardar.',
    empty: 'Este curso todavía no tiene niños.',
    open: 'Marcar',
    comment: 'Comentario para la familia',
    save: 'Guardar',
    cancel: 'Cancelar',
    done: (n: number) => `${String(n)} de 5 áreas marcadas`,
    commented: 'con comentario',
  },
  family: {
    day: 'Agenda del día',
    dayOf: 'Última agenda',
    all: 'Ver días anteriores',
    empty: 'Su docente todavía no envía ninguna agenda.',
    areas: 'Avances por área',
    noAreas: 'Su docente todavía no marca sus avances.',
    comment: 'Comentario de su docente',
    noMarks: 'En este nivel no se ponen notas: se describe qué logra cada niño.',
  },
};
