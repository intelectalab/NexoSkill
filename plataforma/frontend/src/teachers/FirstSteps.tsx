import { Check } from 'lucide-react';

import { Link } from '../ui/Link';
import { useLoad } from '../ui/useLoad';
import { teacher } from './api';
import { texts } from './texts';

const t = texts.start;
const ORDER = ['questions', 'published', 'shared', 'enough', 'presented'] as const;
const places: Record<(typeof ORDER)[number], string> = {
  questions: '/banco',
  published: '/cursos',
  shared: '/cursos',
  enough: '/avance',
  presented: '/presentar',
};

/** En la cuenta personal de un docente: qué sigue, hasta que los da todos. */
export function FirstSteps() {
  const [start] = useLoad(teacher.start, 'start');
  if (start === null || ORDER.every((key) => start[key])) return null;
  const next = ORDER.find((key) => !start[key]);
  return (
    <section className="border-line bg-surface grid gap-3 rounded-2xl border p-5 sm:p-7">
      <h2 className="text-2xl font-bold">{t.title}</h2>
      <ol className="divide-line divide-y">
        {ORDER.map((key, i) => {
          const [name, detail, action] = t.steps[key];
          return (
            <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <span
                aria-hidden="true"
                className={`grid size-9 shrink-0 place-items-center rounded-full font-bold tabular-nums ${start[key] ? 'bg-ok-soft text-ok' : 'bg-soft'}`}
              >
                {start[key] ? <Check className="size-5" strokeWidth={3} /> : i + 1}
              </span>
              <span className="grid min-w-0 flex-1 basis-52">
                <strong className={start[key] ? 'text-muted' : ''}>{name}</strong>
                {!start[key] && (
                  <span className="text-muted">
                    {detail}
                    {key === 'questions' &&
                      start.credits !== null &&
                      ` ${t.credits(start.credits)}`}
                    {key === 'enough' &&
                      start.answers > 0 &&
                      ` ${t.count(start.answers, start.least)}`}
                  </span>
                )}
              </span>
              {start[key] ? (
                <span className="text-ok font-semibold">{t.done}</span>
              ) : (
                key === next && (
                  <Link
                    to={places[key]}
                    className="bg-brand text-on-brand rounded-button inline-flex min-h-11 items-center px-5 font-semibold no-underline hover:brightness-110"
                  >
                    {action}
                  </Link>
                )
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
