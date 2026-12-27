import { useState } from 'react';

import { asApiError } from '../http';
import { Check } from '../ui/Check';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { KID_WAYS, kids, type KidWay } from './api';
import { waysTexts as t } from './texts';

/** «Cómo entran los niños». En un colegio aparece solo si tiene algún salón de kinder. */
export function KidWays({
  always,
  saved,
  onSaved,
}: {
  always: boolean;
  saved: KidWay[];
  onSaved: (ways: KidWay[]) => void;
}) {
  const [rooms] = useLoad(
    (signal) => (always ? Promise.resolve([]) : kids.classrooms(signal)),
    String(always),
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (saved.length === 0 || (!always && !rooms?.length)) return null;
  const change = (way: KidWay, on: boolean) => {
    setBusy(true);
    setProblem(null);
    kids
      .setWays(on ? [...saved, way] : saved.filter((w) => w !== way))
      .then(onSaved, (e: unknown) => setProblem(asApiError(e).message))
      .finally(() => setBusy(false));
  };
  return (
    <section
      aria-busy={busy}
      className="border-box-line bg-box grid content-start gap-4 rounded-2xl border p-5 lg:col-span-2"
    >
      <h2 className="text-2xl font-bold">{t.title}</h2>
      <p>
        {t.detail} {t.last}
      </p>
      {problem && <Notice>{problem}</Notice>}
      <ul className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
        {KID_WAYS.map((way) => {
          const [name, how, place, note] = t.ways[way];
          const on = saved.includes(way);
          return (
            <li key={way}>
              <Check
                checked={on}
                disabled={busy || (on && saved.length === 1)}
                onChange={(e) => change(way, e.target.checked)}
              >
                <span className="block font-semibold">{name}</span>
                <span
                  className={`block text-[15px] ${on ? 'text-ok font-semibold' : 'text-muted'}`}
                >
                  {on ? t.on : t.off}. {t[place]}.
                </span>
                <span className="block">{how}</span>
                <span className="text-muted block">{note}</span>
              </Check>
            </li>
          );
        })}
      </ul>
      {saved.includes('SECRET') && saved.includes('FACES') && (
        <p className="text-warn font-semibold">{t.mix}</p>
      )}
    </section>
  );
}
