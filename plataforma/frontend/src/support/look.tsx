import { useState } from 'react';

import { shortDay, toLocal } from '../dates';
import type { DeskTicket, Priority } from './api';
import { texts } from './texts';

const t = texts.desk;

const looks: Record<Priority, string> = {
  URGENT: 'bg-bad text-surface',
  HIGH: 'bg-bad-soft text-bad',
  MEDIUM: 'bg-warn-soft text-warn',
  LOW: 'bg-soft text-ink',
};
const pill = 'rounded-full px-2.5 py-0.5 text-[15px] font-semibold';

export function PriorityTag({ of }: { of: Priority }) {
  return <span className={`${pill} ${looks[of]}`}>{t.priorities[of]}</span>;
}

/** Cuánto falta para que se venza, o por qué el reloj no corre. */
export function dueText(ticket: Pick<DeskTicket, 'status' | 'due_at'>, now = new Date()): string {
  if (ticket.due_at === null)
    return ticket.status === 'WAITING' ? t.due.waiting : t.statuses[ticket.status];
  const local = toLocal(ticket.due_at);
  const minutes = Math.round((new Date(local).getTime() - now.getTime()) / 60_000);
  if (minutes < 0) return t.due.late;
  if (minutes < 60) return t.due.minutes(Math.max(1, minutes));
  if (minutes < 12 * 60) return t.due.hours(Math.floor(minutes / 60));
  return t.due.day(shortDay(local.slice(0, 10), now).toLowerCase());
}

export function DueTag({ ticket }: { ticket: DeskTicket }) {
  const [now] = useState(() => new Date());
  const soon =
    ticket.due_at !== null &&
    new Date(toLocal(ticket.due_at)).getTime() - now.getTime() < 4 * 60 * 60_000;
  return (
    <span className={`${pill} ${soon ? 'bg-warn-soft text-warn' : 'bg-soft text-ink'}`}>
      {dueText(ticket, now)}
    </span>
  );
}

/** «45 min», «4 h», «2 días»; de los minutos que pasaron de verdad. */
export function span(minutes: number | null, dayHours = 24): string {
  if (minutes === null) return '—';
  if (minutes < 60) return `${String(minutes)} min`;
  const hours = Math.round(minutes / 60);
  const days = hours / dayHours;
  if (days < 1 || (dayHours < 24 && !Number.isInteger(days))) return `${String(hours)} h`;
  const n = Math.round(days);
  return n === 1 ? '1 día' : `${String(n)} días`;
}
