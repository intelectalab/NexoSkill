import { Cancel } from '../ui/Cancel';
import { useState } from 'react';

import { PageTitle } from '../ui/PageTitle';
import { plainDay } from '../dates';
import { useOpening } from '../router';
import { useSay } from '../template';
import { Bar } from '../ui/Bar';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Assignment, type Assignments as All, training } from './api';
import { texts } from './texts';

const t = texts.assignments;
/** Por debajo de esto, el cumplimiento es una alerta. */
export const ENOUGH = 80;

/** Los cursos que la institución pide, a quiénes y hasta cuándo. */
export function Assignments() {
  const say = useSay();
  const [all, error, setAll] = useLoad(training.assignments, 'assignments');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Assignment | null>(null);
  const ready = all !== null && all.courses.length > 0;
  useOpening(ready, () => setAdding(true));
  return (
    <section className="grid gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <PageTitle>{t.title}</PageTitle>
          <p className="text-muted max-w-prose text-lg">{t.detail}</p>
        </div>
        <Button onClick={() => setAdding(true)} disabled={!ready}>
          {say(t.add)}
        </Button>
      </header>
      <Loaded value={all} error={error}>
        {({ data, courses }) => (
          <>
            {data.length === 0 && (
              <p className="text-lg">{say(courses.length === 0 ? t.noCourses : t.empty)}</p>
            )}
            <ul className="grid gap-4 lg:grid-cols-2">
              {data.map((one) => (
                <Card
                  key={one.id}
                  assignment={one}
                  onChange={setAll}
                  onRemove={() => setRemoving(one)}
                />
              ))}
            </ul>
          </>
        )}
      </Loaded>
      {adding && all && (
        <AssignForm
          all={all}
          onSaved={(next) => {
            setAll(next);
            setAdding(false);
          }}
          onClose={() => setAdding(false)}
        />
      )}
      {removing && (
        <Confirm
          title={t.removeTitle(removing.course)}
          detail={say(t.removeDetail)}
          action={t.remove}
          onConfirm={async () => setAll(await training.unassign(removing.id))}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  );
}

function Card({
  assignment: one,
  onChange,
  onRemove,
}: {
  assignment: Assignment;
  onChange: (next: All) => void;
  onRemove: () => void;
}) {
  const remind = useSubmit(async () => onChange(await training.remind(one.id)));
  const missing = one.total - one.ok;
  return (
    <li className="border-box-line bg-box grid content-start gap-3 rounded-2xl border p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <h2 className="min-w-0 text-xl leading-tight font-bold break-words">{one.course}</h2>
        {one.late && missing > 0 && <span className="text-bad font-semibold">{t.late}</span>}
      </div>
      <p className="text-muted break-words">
        {[
          one.area ?? t.everyone,
          texts.required(one.required).toLowerCase(),
          t.until(plainDay(one.due_on)),
          texts.lasts(one.renew_months),
        ].join(' · ')}
      </p>
      {one.total === 0 ? (
        <p>{t.nobody}</p>
      ) : (
        <div className="grid gap-2">
          <Bar
            label={`${t.progress(one.ok, one.total)}: ${one.course}`}
            value={one.ok}
            max={one.total}
          />
          <p className="tabular-nums">
            {t.progress(one.ok, one.total)}
            {missing > 0 && ` · ${t.missing(missing)}`}
          </p>
        </div>
      )}
      {remind.message && <Notice>{remind.message}</Notice>}
      <div className="mt-auto flex flex-wrap gap-3">
        {missing > 0 && (
          <Button
            look="plain"
            onClick={remind.run}
            disabled={remind.busy || one.reminded_today}
            aria-label={`${one.reminded_today ? t.reminded : t.remind}: ${one.course}`}
          >
            {one.reminded_today ? t.reminded : t.remind}
          </Button>
        )}
        <Button look="plain" onClick={onRemove} aria-label={`${t.remove}: ${one.course}`}>
          {t.remove}
        </Button>
      </div>
    </li>
  );
}

/** «2027-03-31», en el día de quien mira. */
const inDays = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

function AssignForm({
  all,
  onSaved,
  onClose,
}: {
  all: All;
  onSaved: (next: All) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [course, setCourse] = useState('');
  const [area, setArea] = useState('');
  const [due, setDue] = useState(() => inDays(30));
  const [renew, setRenew] = useState('12');
  const [required, setRequired] = useState(true);
  const form = useSubmit(async () => {
    onSaved(
      await training.assign({
        course_id: course,
        area_id: area || null,
        required,
        due_on: due,
        renew_months: renew === '' ? null : Number(renew),
      }),
    );
  });
  return (
    <Dialog title={say(t.add)} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-5">
        {form.message && <Notice>{form.message}</Notice>}
        <Select
          label={say(t.course)}
          options={{
            '': say(t.choose),
            ...Object.fromEntries(all.courses.map((c) => [c.id, c.title])),
          }}
          value={course}
          error={form.fields.course_id}
          onChange={(e) => setCourse(e.target.value)}
        />
        <Select
          label={t.who}
          options={{ '': t.everyone, ...Object.fromEntries(all.areas.map((a) => [a.id, a.name])) }}
          value={area}
          error={form.fields.area_id}
          onChange={(e) => setArea(e.target.value)}
        />
        <Field
          label={t.due}
          hint={t.dueHint}
          type="date"
          min={inDays(0)}
          value={due}
          error={form.fields.due_on}
          onChange={(e) => setDue(e.target.value)}
        />
        <div className="grid gap-1">
          <Select
            label={t.renew}
            options={t.renewOptions}
            value={renew}
            error={form.fields.renew_months}
            onChange={(e) => setRenew(e.target.value)}
          />
          {renew !== '' && <p className="text-muted">{t.renewHint}</p>}
        </div>
        <Check checked={required} onChange={(e) => setRequired(e.target.checked)}>
          <span className="block font-semibold">{t.required}</span>
          <span className="text-muted">{t.requiredHint}</span>
        </Check>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.assign}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
