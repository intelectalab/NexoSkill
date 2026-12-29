import { Cancel } from '../../ui/Cancel';
import { type ReactNode, useState } from 'react';

import { fromLocal } from '../../dates';
import { Tag } from '../../participation/common';
import { type CourseOffer, money } from '../../sales/api';
import { texts as moduleTexts } from '../../sales/moduleTexts';
import { useSay } from '../../template';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { Link } from '../../ui/Link';
import { Notice } from '../../ui/Notice';
import { useSubmit } from '../../ui/useSubmit';
import { courses, type Draft } from '../api';
import { texts as common } from '../texts';
import { texts } from './texts';

const t = texts.publish;

/** Lo que está y lo que falta. Nada de esto impide publicar, salvo lo que diga el servidor. */
function checks(course: Draft, offer: CourseOffer | null): [ready: boolean, text: string][] {
  const about: [boolean, string][] =
    course.cover && course.summary
      ? [[true, t.about]]
      : [
          ...(course.cover ? [] : [[false, t.noImage] as [boolean, string]]),
          ...(course.summary ? [] : [[false, t.noSummary] as [boolean, string]]),
        ];
  const { starts_on = null, ends_on = null, access_days = null } = course;
  const dates: [boolean, string] = starts_on
    ? [true, `${t.dates}: ${texts.between(starts_on, ends_on)}`]
    : access_days !== null
      ? [true, `${t.dates}: ${texts.daysEach(access_days)}`]
      : course.mode === 'SELF' || course.mode === 'MOCKS'
        ? [true, course.mode === 'SELF' ? common.card.self : common.card.mocks]
        : [false, t.noStart];
  const sale: [boolean, string][] =
    offer === null
      ? []
      : !offer.listed
        ? [[true, t.noSale]]
        : offer.price === null
          ? [[false, t.noPrice]]
          : offer.mode === 'MODULES' && offer.modules
            ? [
                [
                  true,
                  t.price(
                    moduleTexts.about(
                      money(offer.modules.initial),
                      offer.modules.parts.length,
                      money(offer.modules.total),
                    ),
                  ),
                ],
                ...offer.modules.modules
                  .filter((m) => m.part === null)
                  .map((m): [boolean, string] => [false, t.unopened(m.title)]),
              ]
            : [[true, t.price(money(offer.price))]];
  return [
    ...about,
    dates,
    ...sale,
    ...(course.mode === 'MOCKS'
      ? [[true, t.noMocks] as [boolean, string]]
      : course.sections
          .filter((s) => s.items.length === 0)
          .map((s): [boolean, string] => [false, t.emptyModule(s.title)])),
    ...((course.teachers ?? []).length === 0 ? [[false, t.noTeacher] as [boolean, string]] : []),
  ];
}

export function Publish({
  course,
  offer,
  before,
  onSaved,
  onDone,
  onLeave,
}: {
  course: Draft;
  offer: CourseOffer | null;
  /** Lo que falte guardar, primero. */
  before: () => Promise<void>;
  onSaved: (next: Draft) => void;
  onDone: () => void;
  onLeave: () => void;
}) {
  const say = useSay();
  const [programming, setProgramming] = useState(false);
  const publish = useSubmit(async () => {
    await before();
    await courses.publish(course.id);
    onSaved(await courses.get(course.id));
    onDone();
  });
  const cancel = useSubmit(async () => onSaved(await courses.schedule(course.id, null)));
  const problem = publish.fields.publish ?? publish.message ?? cancel.message;
  const row = (key: string, ready: boolean, children: ReactNode) => (
    <li key={key} className="flex items-start gap-3">
      <span
        className={`mt-0.5 shrink-0 rounded-full px-2.5 py-0.5 text-[0.9375rem] font-semibold ${ready ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn'}`}
      >
        {ready ? `✓ ${t.ready}` : t.missing}
      </span>
      <span className="min-w-0 break-words">{children}</span>
    </li>
  );
  return (
    <>
      {course.publish_problem && <Notice>{t.problem(course.publish_problem)}</Notice>}
      <ul className="grid gap-3">
        {checks(course, offer).map(([ready, text]) => row(text, ready, say(text)))}
      </ul>
      <Link
        to={`/cursos/${course.id}`}
        className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold"
      >
        {course.mode === 'MOCKS' ? t.goMocks : t.goContent}
      </Link>
      {problem && <Notice>{problem}</Notice>}
      {course.archived ? (
        <p>{say(t.archived)}</p>
      ) : (
        <>
          {course.publish_at && (
            <p className="flex flex-wrap items-center gap-3">
              <Tag>{t.programmed(course.publish_at)}</Tag>
              <Button look="plain" disabled={cancel.busy} onClick={cancel.run}>
                {t.unprogram}
              </Button>
            </p>
          )}
          {course.version !== null && !course.has_changes ? (
            <p className="text-ok font-semibold">{say(t.upToDate)}</p>
          ) : (
            <div className="flex flex-wrap gap-3">
              <Button disabled={publish.busy} onClick={publish.run}>
                {course.version === null ? t.publish : t.publishChanges}
              </Button>
              <Button look="plain" onClick={() => setProgramming(true)}>
                {t.program}
              </Button>
              {course.version === null && (
                <Button look="plain" onClick={onLeave}>
                  {t.keepDraft}
                </Button>
              )}
            </div>
          )}
        </>
      )}
      {programming && (
        <Program
          course={course}
          before={before}
          onSaved={(next) => {
            onSaved(next);
            setProgramming(false);
          }}
          onClose={() => setProgramming(false)}
        />
      )}
    </>
  );
}

function Program({
  course,
  before,
  onSaved,
  onClose,
}: {
  course: Draft;
  before: () => Promise<void>;
  onSaved: (next: Draft) => void;
  onClose: () => void;
}) {
  const [at, setAt] = useState('');
  const form = useSubmit(async () => {
    await before();
    onSaved(await courses.schedule(course.id, fromLocal(at)));
  });
  return (
    <Dialog title={t.program} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.programAt}
          hint={t.programHint}
          type="datetime-local"
          value={at}
          onChange={(e) => setAt(e.target.value)}
          error={form.fields.publish_at ?? form.fields.at}
        />
        <div className="flex flex-wrap gap-3">
          <Button
            type="submit"
            disabled={form.busy || at === ''}
            reason={at === '' && 'Falta elegir el día y la hora.'}
          >
            {t.program}
          </Button>
          <Cancel onClose={onClose}>{common.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
