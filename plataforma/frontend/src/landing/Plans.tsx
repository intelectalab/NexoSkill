import { useState } from 'react';

import type { Landing, Plan } from './api';
import { opens, pages } from './pages';
import { GoButton, Ticks } from './parts';
import { texts } from './texts';

const t = texts.plans;

/** «S/ 290 al mes» se lee con la cifra grande y lo demás pequeño. */
export function splitPrice(price: string): [string, string] {
  const found = /^(\D{0,4}\s?[\d.,]*\d)\s*(.*)$/.exec(price.trim());
  return found ? [found[1] ?? '', found[2] ?? ''] : [price, ''];
}

const amount = (price: string) =>
  Number(
    splitPrice(price)[0]
      .replace(/[^\d.]/g, '')
      .replace(/^\./, ''),
  );

/** Cuántos meses no se pagan al elegir el año. Solo se dice si es igual en todos los planes. */
export function freeMonths(plans: Plan[]): number | null {
  const all = plans.map((plan) =>
    plan.yearly ? 12 - amount(plan.yearly) / amount(plan.price) : 0,
  );
  const [first = 0] = all;
  return all.every((n) => Math.abs(n - first) < 0.01) &&
    first >= 1 &&
    Math.abs(first - Math.round(first)) < 0.01
    ? Math.round(first)
    : null;
}

/** Los planes que escribió el equipo. */
export function Plans({ plans, landing }: { plans: Plan[]; landing: Landing }) {
  const [yearly, setYearly] = useState(false);
  const choice = plans.some((plan) => plan.yearly);
  const free = freeMonths(plans);
  return (
    <>
      {choice && (
        <div
          role="group"
          aria-label={t.period}
          className="bg-site-veil inline-flex rounded-lg p-1.25"
        >
          {[false, true].map((year) => (
            <button
              key={String(year)}
              type="button"
              aria-pressed={yearly === year}
              onClick={() => setYearly(year)}
              className={`min-h-11 rounded-lg px-4 py-1.75 font-semibold ${yearly === year ? 'bg-site-deep text-white' : ''}`}
            >
              {year ? t.yearly : t.monthly}
              {year && free !== null && `, ${t.free(free)}`}
            </button>
          ))}
        </div>
      )}
      <ul
        className={`mt-7.5 mb-4.5 grid w-full gap-3.5 text-left @[560px]:grid-cols-2 ${plans.length === 3 ? '@[980px]:grid-cols-3' : plans.length > 3 ? '@[980px]:grid-cols-4' : ''}`}
      >
        {plans.map((plan, i) => {
          const [big, rest] = splitPrice(yearly && plan.yearly ? plan.yearly : plan.price);
          const list = (plan.text ?? '').split('\n').filter((line) => line.trim() !== '');
          return (
            <li
              key={i}
              className={`flex flex-col gap-2.5 rounded-2xl border p-6 ${plan.featured ? 'border-site-deep bg-site-deep text-white' : 'border-line bg-surface'}`}
            >
              <h3 className="text-[1.3rem] font-bold tracking-[-0.02em] break-words">
                {plan.title}
              </h3>
              <p className="break-words">
                <b className="text-[2.05rem] leading-none font-bold tracking-[-0.03em]">{big}</b>{' '}
                {rest}
              </p>
              <Ticks
                list={list}
                mark={plan.featured ? 'text-site-amber' : 'text-brand'}
                className="mt-1.5 mb-3 flex-1 content-start gap-2.5"
              />
              {landing.form && (
                <GoButton
                  to={opens(landing, 'trial') ? pages.trial : pages.demo}
                  look={plan.featured ? 'main' : 'brand'}
                >
                  {t.ask}
                </GoButton>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-muted text-[0.94rem]">
        {t.note}
        {landing.offered.length > 0 && ` ${t.launch}`}
      </p>
    </>
  );
}
