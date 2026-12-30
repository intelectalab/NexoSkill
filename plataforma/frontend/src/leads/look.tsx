import { type SelectHTMLAttributes, useState } from 'react';

import { dayOf, shortDay } from '../dates';
import { brief } from '../money';
import type { CrmSetup, Lead, Step } from './api';
import { texts as t, type Whose } from './texts';

/** En la moneda de quien la mira: «S/ 590» sin céntimos cuando no los hay, como se lee en una lista. */
export const soles = (amount: string) => brief(amount);
/** «Academia Cumbre» es la institución; de una persona interesada en un curso, su nombre. */
export const titleOf = (lead: Pick<Lead, 'name' | 'interest'>, whose: Whose) =>
  whose === 'platform' ? (lead.interest ?? lead.name) : lead.name;
export const underOf = (lead: Pick<Lead, 'name' | 'interest'>, whose: Whose) =>
  whose === 'platform' ? (lead.interest === null ? null : lead.name) : lead.interest;

/** Los planes que NexoSkill vende, para elegir cuál le interesa. */
export const planOptions = (setup: CrmSetup | null, more: Record<string, string> = {}) => ({
  '': t.data.noPlan,
  ...more,
  ...Object.fromEntries((setup?.products ?? []).map((p) => [p.id, p.title])),
});

/** «enero», para «2027-01». */
export const monthName = (month: string, year = false) => {
  const name = new Intl.DateTimeFormat('es-PE', { month: 'long' })
    .format(new Date(`${month}-15T12:00:00`))
    .toLowerCase();
  return year ? `${name} de ${month.slice(0, 4)}` : name;
};

/** Cuántos días faltan, o menos de cero si ya pasó. */
const daysTo = (on: string, now: Date) =>
  Math.round(
    (new Date(`${on}T12:00:00`).getTime() - new Date(`${dayOf(now)}T12:00:00`).getTime()) /
      86_400_000,
  );

/** Rojo si está atrasado, ámbar si toca hoy o falta, y sin color si es después. */
export function nextLook(step: Step | null, now: Date): { text: string; tone: string } {
  const warn = 'bg-warn-soft text-warn';
  if (step === null) return { text: t.next.none, tone: warn };
  const days = daysTo(step.on, now);
  if (days < 0) return { text: t.next.late(-days), tone: 'bg-bad-soft text-bad' };
  if (step.kind === 'TRIAL')
    return { text: t.next.trial(days), tone: days <= 7 ? warn : 'bg-soft text-ink' };
  return {
    text: t.next.at(step.title, shortDay(step.on, now).toLowerCase(), step.time),
    tone: days === 0 ? warn : 'bg-soft text-ink',
  };
}

export function NextTag({ step }: { step: Step | null }) {
  const [now] = useState(() => new Date());
  const { text, tone } = nextLook(step, now);
  return (
    <span
      title={step?.title}
      className={`inline-block max-w-full rounded-full px-2.5 py-0.5 text-[0.9375rem] font-semibold break-words ${tone}`}
    >
      {text}
    </span>
  );
}

/** Un filtro: su nombre es la primera opción. */
export function Pick({
  name,
  options,
  others = [],
  value,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  name: string;
  options: [string, string][];
  /** Van aparte: lo que piden y no se ofrece. */
  others?: [string, string][];
}) {
  return (
    <select
      aria-label={name}
      value={value}
      className={`bg-surface min-h-11 max-w-44 rounded-xl border px-3 font-semibold max-sm:max-w-none ${value ? 'border-brand' : 'border-line'}`}
      {...props}
    >
      <option value="">{name}</option>
      {options.map(([key, text]) => (
        <option key={key} value={key}>
          {text}
        </option>
      ))}
      {others.length > 0 && (
        <optgroup label={t.filters.others}>
          {others.map(([key, text]) => (
            <option key={key} value={key}>
              {text}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}
