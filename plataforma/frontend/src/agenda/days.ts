import type { Entry } from './api';

const pad = (n: number) => String(n).padStart(2, '0');

/** El día en la hora de quien mira: «2026-12-21». */
export const dayKey = (d: Date) =>
  `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Las semanas completas que muestran ese mes, de lunes a domingo. */
export function weeksOf(year: number, month: number): Date[] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const total = Math.ceil((lead + new Date(year, month + 1, 0).getDate()) / 7) * 7;
  return Array.from({ length: total }, (_, i) => new Date(year, month, 1 - lead + i));
}

/** La semana de ese día, de lunes a domingo. */
export const weekOf = (d: Date): Date[] =>
  Array.from(
    { length: 7 },
    (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7) + i),
  );

export function byDay(entries: Entry[]): Map<string, Entry[]> {
  const days = new Map<string, Entry[]>();
  for (const entry of entries) {
    const key = dayKey(new Date(entry.at));
    days.set(key, [...(days.get(key) ?? []), entry]);
  }
  return days;
}
