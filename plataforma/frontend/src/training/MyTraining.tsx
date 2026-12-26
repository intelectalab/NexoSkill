import { useState } from 'react';

import { plainDay } from '../dates';
import { Hero, heroMain } from '../institution/Hero';
import { useSay } from '../template';
import { Confirm } from '../ui/Confirm';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Ring } from '../ui/Ring';
import { useLoad } from '../ui/useLoad';
import { type MyCourse, training } from './api';
import { texts } from './texts';

const t = texts.mine;
const plain =
  'border-line hover:bg-soft rounded-button inline-flex min-h-11 items-center border px-5 font-semibold no-underline';

/** Lo que la institución le pidió a esta persona: cómo va, qué vence primero y con qué sigue. */
export function MyTraining() {
  const say = useSay();
  const [mine, error, setMine] = useLoad(training.mine, 'training');
  const [renewing, setRenewing] = useState<MyCourse | null>(null);
  return (
    <Loaded value={mine} error={error}>
      {({ area, courses }) => {
        const required = courses.filter((c) => c.required);
        const missing = required.filter((c) => c.state !== 'OK');
        const first = missing[0];
        const percent =
          required.length === 0
            ? 100
            : Math.floor((100 * (required.length - missing.length)) / required.length);
        if (courses.length === 0)
          return (
            <section className="grid gap-3">
              <h2 className="text-2xl font-bold">{t.title}</h2>
              <p>{say(t.empty)}</p>
            </section>
          );
        return (
          <div className="grid gap-7">
            <Hero label={t.title} aside={<Share percent={percent} />}>
              {area && <p>{area}</p>}
              <h2 className="text-3xl leading-tight font-bold text-balance">
                {missing.length === 0 ? t.done : say(t.missing(missing.length))}
              </h2>
              <p>
                {first ? t.first(plainDay(first.due_on), first.state === 'LATE') : t.doneDetail}
              </p>
              {first && !first.can_renew && (
                <Link to={`/cursos/${first.course_id}`} className={`${heroMain} mt-3`}>
                  {first.percent > 0 ? t.go : t.start}
                  <span className="sr-only">: {first.title}</span>
                </Link>
              )}
              {first?.can_renew && (
                <button
                  type="button"
                  onClick={() => setRenewing(first)}
                  className={`${heroMain} mt-3`}
                >
                  {t.renew}
                  <span className="sr-only">: {first.title}</span>
                </button>
              )}
            </Hero>
            <section className="grid gap-3">
              <h2 className="text-2xl font-bold">{t.list}</h2>
              <ul className="grid gap-2.5">
                {courses.map((c) => (
                  <Row key={c.course_id} course={c} onRenew={() => setRenewing(c)} />
                ))}
              </ul>
            </section>
            {renewing && (
              <Confirm
                title={t.renewTitle(renewing.title)}
                detail={say(t.renewDetail)}
                action={t.renew}
                onConfirm={async () => setMine(await training.renew(renewing.course_id))}
                onClose={() => setRenewing(null)}
              />
            )}
          </div>
        );
      }}
    </Loaded>
  );
}

function Row({ course: c, onRenew }: { course: MyCourse; onRenew: () => void }) {
  const detail = [
    texts.required(c.required),
    c.state === 'OK'
      ? c.valid_until && t.valid(plainDay(c.valid_until))
      : t.due(plainDay(c.due_on), c.state === 'LATE'),
    c.state !== 'OK' && texts.lasts(c.renew_months),
  ].filter(Boolean);
  return (
    <li className="border-line bg-surface flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border px-4 py-3">
      <Ring label={c.title} percent={c.percent} />
      <span className="min-w-0 flex-1 basis-48 leading-tight">
        <b className="block break-words">{c.title}</b>
        <span className="text-muted">{detail.join(' · ')}</span>
      </span>
      {c.state !== 'PENDING' && (
        <span className={`font-semibold ${c.state === 'OK' ? 'text-ok' : 'text-bad'}`}>
          {c.state === 'OK' ? t.ok : t.late}
        </span>
      )}
      {c.can_renew ? (
        <button type="button" onClick={onRenew} className={plain}>
          {t.renew}
          <span className="sr-only">: {c.title}</span>
        </button>
      ) : (
        <Link to={`/cursos/${c.course_id}`} className={plain}>
          {c.percent === 100 ? t.see : c.percent > 0 ? t.go : t.start}
          <span className="sr-only">: {c.title}</span>
        </Link>
      )}
    </li>
  );
}

/** El anillo grande de la franja: cuánto de lo obligatorio está al día. */
const Share = ({ percent }: { percent: number }) => (
  <span
    role="img"
    aria-label={`${String(percent)}%`}
    className="relative grid size-28 place-items-center text-2xl font-bold tabular-nums"
  >
    <svg aria-hidden="true" viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
      <circle cx="18" cy="18" r="15.5" className="stroke-hero-ink/20 fill-none" strokeWidth="3.5" />
      <circle
        cx="18"
        cy="18"
        r="15.5"
        pathLength="100"
        className="stroke-accent fill-none"
        strokeWidth="3.5"
        strokeDasharray={`${String(percent)} 100`}
      />
    </svg>
    {percent}%
  </span>
);
