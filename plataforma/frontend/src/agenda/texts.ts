import { hour } from '../dates';
import type { Counts, EntryKind, EventAudience, Mark } from './api';

const classes = (n: number) => (n === 1 ? '1 clase' : `${String(n)} clases`);

export const texts = {
  calendar: {
    title: 'Calendario',
    previous: 'Mes anterior',
    next: 'Mes siguiente',
    today: 'Hoy',
    add: 'Agregar un evento',
    edit: 'Cambiar',
    remove: 'Quitar',
    removeDetail: 'Desaparece del calendario de todos los que lo ven.',
    whole: 'Ver todo el mes',
    emptyMonth: 'No hay nada con fecha en este mes.',
    emptyDay: 'No hay nada este día.',
    days: ['L', 'M', 'X', 'J', 'V', 'S', 'D'],
    dayLabel: (date: string, n: number) =>
      n === 0 ? date : n === 1 ? `${date}: 1 cosa` : `${date}: ${String(n)} cosas`,
    kinds: {
      OPENS: 'Se abre',
      CLOSES: 'Cierra',
      DUE: 'Fecha de entrega',
      CLASS: 'Clase en vivo',
      EVENT: 'Evento',
    } satisfies Record<EntryKind, string>,
    lasts: (iso: string, minutes: number) =>
      `${hour(iso)} a ${hour(new Date(new Date(iso).getTime() + minutes * 60000).toISOString())}`,
    done: 'Terminado',
    cancelled: 'Se canceló',
    link: 'Abrir enlace',
    who: {
      PERSONAL: 'Solo yo',
      COURSE: 'Un curso',
      STAFF: 'Los docentes',
      ALL: 'Toda la institución',
    } satisfies Record<EventAudience, string>,
    onlyMe: 'Solo lo ves tú',
  },
  form: {
    create: 'Agregar un evento',
    edit: 'Cambiar el evento',
    title: 'Qué es',
    at: 'Día y hora',
    minutes: 'Cuánto dura, en minutos',
    url: 'Enlace',
    urlHint: 'Puedes dejarlo vacío.',
    audience: 'Quién lo ve',
    course: 'Curso',
    save: 'Guardar',
    cancel: 'Cancelar',
  },
  soon: {
    title: 'Próximos 7 días',
    empty: 'Estás al día: no hay nada con fecha esta semana.',
    more: 'Ver el calendario',
  },
  attendance: {
    marks: {
      PRESENT: 'Asistió',
      LATE: 'Tarde',
      ABSENT: 'Faltó',
      EXCUSED: 'Justificada',
    } satisfies Record<Mark, string>,
    take: 'Pasar lista',
    takeFor: (title: string) => `Pasar lista de «${title}»`,
    pending: 'Clases en vivo sin lista',
    excuses: 'Faltas por justificar',
    excuseOn: (date: string) => `Faltó el ${date}`,
    accept: 'Aceptar',
    reject: 'No aceptar',
    sheets: 'Listas pasadas',
    noSheets: 'Todavía no pasaste lista en este curso.',
    students: 'Por alumno',
    noStudents: 'Este curso todavía no tiene alumnos.',
    counts: (c: Counts) =>
      [
        `${String(c.PRESENT)} a tiempo`,
        c.LATE > 0 && `${String(c.LATE)} tarde`,
        c.ABSENT > 0 && `${String(c.ABSENT)} ${c.ABSENT === 1 ? 'falta' : 'faltas'}`,
        c.EXCUSED > 0 && `${String(c.EXCUSED)} ${c.EXCUSED === 1 ? 'justificada' : 'justificadas'}`,
      ]
        .filter(Boolean)
        .join(' · '),
    percent: (n: number) => `${String(n)} %`,
    none: 'Sin listas todavía',
    open: 'Abrir',
    date: 'Día',
    title: 'Tema o nota',
    titleHint: 'Puedes dejarlo vacío.',
    suggested:
      'Marcamos a quienes abrieron la sala desde aquí. No prueba que se quedaron: revísalo antes de guardar.',
    joined: (iso: string) => `Abrió la sala a las ${hour(iso)}`,
    reasonMissing: 'Escribe el motivo.',
    reasonFor: (name: string) => `Motivo de ${name}`,
    save: 'Guardar lista',
    cancel: 'Cancelar',
    remove: 'Borrar lista',
    removeDetail: 'Se borra la asistencia de todos en ese día. No se puede recuperar.',
    mine: 'Tu asistencia',
    mineCounts: (c: Counts) => {
      const total = c.PRESENT + c.LATE + c.ABSENT;
      return c.percent === null
        ? 'Tus faltas están justificadas.'
        : `Asististe a ${String(c.PRESENT + c.LATE)} de ${classes(total)}: ${String(c.percent)} %`;
    },
    detail: 'Ver día por día',
  },
};
