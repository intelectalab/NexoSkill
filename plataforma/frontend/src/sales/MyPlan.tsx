import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { plainDay } from '../dates';
import { card, Tag } from '../participation/common';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useSubmit } from '../ui/useSubmit';
import { type Mine, money, type MyPlan as Plan, shop } from './api';
import { texts } from './texts';

const t = texts.mine.plan;

/** Su plan por mes: hasta cuándo, con qué cursos, y cómo cambiarlos o dejarlo. */
export function MyPlan({ plan, onChange }: { plan: Plan; onChange: (next: Mine) => void }) {
  const say = useSay();
  // instead: el curso que deja; null, elige uno más
  const [choosing, setChoosing] = useState<{ instead: Plan['courses'][number] | null } | null>(
    null,
  );
  const [cancelling, setCancelling] = useState(false);
  const resume = useSubmit(async () => onChange(await shop.resumePlan()));
  const resumeProblem = resume.message ?? resume.fields.plan;
  const day = plan.renews_on ? plainDay(plan.renews_on) : '';
  const free = plan.included === null || plan.courses.length < plan.included;
  return (
    <section className={card}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 flex-1 basis-56 gap-1">
          <h2 className="text-2xl font-bold break-words">{t.title(plan.title)}</h2>
          <p>{say(plan.cancelling ? t.until(day) : t.renews(day, plan.late))}</p>
        </div>
        <div className="grid justify-items-start gap-1 sm:justify-items-end">
          <span className="text-xl font-bold">{texts.plan.monthly(money(plan.price))}</span>
          {plan.late && !plan.cancelling && <Tag warn>{texts.plan.late}</Tag>}
        </div>
      </header>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="text-lg font-bold">{say(t.courses)}</h3>
        <span>{say(t.chosen(plan.courses.length, plan.included))}</span>
      </div>
      {plan.courses.length === 0 ? (
        <Empty>{t.none}</Empty>
      ) : (
        <ul className="sheet divide-line divide-y">
          {plan.courses.map((course) => (
            <li key={course.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
              <span className="min-w-0 flex-1 basis-48 font-semibold break-words">
                {course.title}
              </span>
              <Link
                to={`/cursos/${course.id}`}
                className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
                aria-label={`${texts.catalog.enter}: ${course.title}`}
              >
                {texts.catalog.enter}
              </Link>
              {plan.may_change && plan.options.length > 0 && (
                <Button
                  look="plain"
                  aria-label={`${t.change}: ${course.title}`}
                  onClick={() => setChoosing({ instead: course })}
                >
                  {t.change}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {plan.included !== null && !plan.may_change && <p className="text-muted">{t.changed}</p>}
      {free && plan.options.length === 0 && <p className="text-muted">{say(t.noOptions)}</p>}
      {resumeProblem && <Notice>{resumeProblem}</Notice>}
      <div className="flex flex-wrap gap-3">
        {free && plan.options.length > 0 && (
          <Button onClick={() => setChoosing({ instead: null })}>{say(t.choose)}</Button>
        )}
        {plan.cancelling ? (
          <Button look="plain" disabled={resume.busy} onClick={resume.run}>
            {t.resume}
          </Button>
        ) : (
          <Button look="plain" onClick={() => setCancelling(true)}>
            {t.cancel}
          </Button>
        )}
      </div>
      {choosing && (
        <Choose
          options={plan.options}
          instead={choosing.instead}
          onDone={(next) => {
            onChange(next);
            setChoosing(null);
          }}
          onClose={() => setChoosing(null)}
        />
      )}
      {cancelling && (
        <Confirm
          title={t.cancelTitle}
          detail={say(t.cancelDetail(day))}
          action={t.cancelYes}
          cancel={t.cancelNo}
          onConfirm={async () => onChange(await shop.cancelPlan())}
          onClose={() => setCancelling(false)}
        />
      )}
    </section>
  );
}

function Choose({
  options,
  instead,
  onDone,
  onClose,
}: {
  options: Plan['options'];
  instead: Plan['courses'][number] | null;
  onDone: (next: Mine) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [course, setCourse] = useState('');
  const form = useSubmit(async () => onDone(await shop.choose(course, instead?.id ?? null)));
  const problem = form.message ?? form.fields.plan ?? form.fields.instead;
  return (
    <Dialog title={say(instead ? t.changeTitle(instead.title) : t.chooseTitle)} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        {instead && <p>{say(t.changeDetail)}</p>}
        {problem && <Notice>{problem}</Notice>}
        <Select
          label={say(t.which)}
          options={{ '': t.pick, ...Object.fromEntries(options.map((o) => [o.id, o.title])) }}
          value={course}
          error={form.fields.course_id}
          onChange={(e) => setCourse(e.target.value)}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {say(instead ? t.changeYes : t.choose)}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
