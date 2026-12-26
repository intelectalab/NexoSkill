import { hour } from '../dates';
import type { Entry, EntryGroup } from './api';
import { texts } from './texts';

const t = texts.calendar;

/** El color de cada cosa. Va siempre junto a su nombre. */
export const paint: Record<EntryGroup, string> = {
  CLASS: 'bg-day-class',
  DUE: 'bg-day-due',
  EXAM: 'bg-day-exam',
  PAYMENT: 'bg-day-pay',
  COURSE: 'bg-day-course',
  EVENT: 'bg-day-event',
};

/** Lo que dice en una celda: «Se cierra: Informe», «19:00 Clase 3». */
export const short = (e: Entry) =>
  e.kind === 'PAYMENT'
    ? e.title
    : e.kind === 'STARTS' || e.kind === 'ENDS' || e.kind === 'OPENS' || e.kind === 'CLOSES'
      ? `${t.kinds[e.kind]}: ${e.title}`
      : e.kind === 'DUE'
        ? `${t.kinds.DUE}: ${e.title}`
        : `${hour(e.at)} ${e.title}`;

/** A la misma hora, otro día. */
export function onDay(e: Entry, day: string): string {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
  const at = new Date(e.at);
  at.setFullYear(y, m - 1, d);
  return at.toISOString();
}
