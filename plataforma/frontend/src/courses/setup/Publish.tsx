import { Cancel } from '../../ui/Cancel';
import { type ReactNode, useState } from 'react';

import { fromLocal } from '../../dates';
import { Tag } from '../../participation/common';
import type { CourseOffer } from '../../sales/api';
import { useMay } from '../../permissions';
import { useSay } from '../../template';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { Link } from '../../ui/Link';
import { Notice } from '../../ui/Notice';
import { useSubmit } from '../../ui/useSubmit';
import { courses, type Draft } from '../api';
import { texts as common } from '../texts';
import { checks } from './checks';
import { texts } from './texts';

const t = texts.publish;

export function Publish({
  course,
  offer,
  before,
  onSaved,
  onDone,
}: {
  course: Draft;
  offer: CourseOffer | null;
  /** Lo que falte guardar, primero. */
  before: () => Promise<void>;
  onSaved: (next: Draft) => void;
  onDone: () => void;
}) {
  const say = useSay();
  const publishes = useMay('courses.publish');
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
          ) : !publishes ? (
            <p>{common.editor.waits}</p>
          ) : (
            <div className="flex flex-wrap gap-3">
              <Button disabled={publish.busy} onClick={publish.run}>
                {course.version === null ? t.publish : t.publishChanges}
              </Button>
              <Button look="plain" onClick={() => setProgramming(true)}>
                {t.program}
              </Button>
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
