import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';

import { courses } from '../courses/api';
import { fromLocal, plainDay, toLocal } from '../dates';
import type { Role } from '../institution/api';
import { useOpening } from '../router';
import { useMay } from '../permissions';
import { useFeature } from '../template';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { agenda, type Entry, type EventAudience } from './api';
import { byDay, dayKey, weeksOf } from './days';
import { EntryRow } from './EntryRow';
import { texts as weekTexts } from './scheduleTexts';
import { texts } from './texts';

const t = texts.calendar;
const f = texts.form;

export function Calendar({ role }: { role: Role }) {
  const today = dayKey(new Date());
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return { y: now.getFullYear(), m: now.getMonth() };
  });
  const [day, setDay] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState<Entry | 'new' | null>(null);
  const [removing, setRemoving] = useState<Entry | null>(null);

  const cells = weeksOf(month.y, month.m);
  const from = cells[0] as Date;
  const end = new Date(from);
  end.setDate(from.getDate() + cells.length);
  const key = `${String(month.y)}-${String(month.m)}`;
  const [loaded, error] = useLoad(
    async (signal) => ({ key, list: await agenda.between(from, end, signal) }),
    `${key}|${String(version)}`,
  );
  // Mientras llega otro mes no se muestra el anterior como si fuera ese
  const entries = loaded?.key === key ? loaded.list : null;
  const days = byDay(entries ?? []);
  const name = new Intl.DateTimeFormat('es-PE', { month: 'long', year: 'numeric' }).format(
    new Date(month.y, month.m, 1),
  );
  const go = (step: number) => {
    const next = new Date(month.y, month.m + step, 1);
    setMonth({ y: next.getFullYear(), m: next.getMonth() });
    setDay(null);
  };
  const inMonth = (d: Date) => d.getMonth() === month.m;
  const shown =
    day === null ? cells.filter((d) => inMonth(d) && days.has(dayKey(d))).map(dayKey) : [day];

  const edits = useMay('calendar.edit');
  useOpening(edits, () => setEditing('new'));
  const timetable = useFeature('timetable');
  return (
    <section className="grid gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="text-4xl font-bold">{t.title}</h1>
          {timetable && (
            <Link to="/horario" className="text-brand-ink justify-self-start font-semibold">
              {role === 'COORDINATOR' ? weekTexts.links : weekTexts.link}
            </Link>
          )}
        </div>
        {edits && (
          <Button onClick={() => setEditing('new')}>
            <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.add}
          </Button>
        )}
      </header>

      <div className="grid gap-6 lg:grid-cols-[24rem_1fr]">
        <div className="border-line bg-surface grid content-start gap-3 self-start rounded-2xl border p-3 sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label={t.previous}
              onClick={() => go(-1)}
              className="hover:bg-soft grid size-11 place-items-center rounded-full"
            >
              <ChevronLeft aria-hidden="true" />
            </button>
            <h2 aria-live="polite" className="text-xl font-bold first-letter:uppercase">
              {name}
            </h2>
            <button
              type="button"
              aria-label={t.next}
              onClick={() => go(1)}
              className="hover:bg-soft grid size-11 place-items-center rounded-full"
            >
              <ChevronRight aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1">
            {t.days.map((d) => (
              <span
                key={d}
                aria-hidden="true"
                className="text-muted text-center text-[15px] font-semibold"
              >
                {d}
              </span>
            ))}
            {cells.map((d) => {
              const k = dayKey(d);
              const n = days.get(k)?.length ?? 0;
              if (!inMonth(d)) return <span key={k} />;
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={day === k}
                  aria-current={k === today ? 'date' : undefined}
                  aria-label={t.dayLabel(plainDay(k), n)}
                  onClick={() => setDay(day === k ? null : k)}
                  className={`grid h-11 place-items-center content-center rounded-xl tabular-nums ${
                    day === k
                      ? 'bg-brand text-on-brand font-bold'
                      : k === today
                        ? 'border-brand-ink hover:bg-soft border-2 font-bold'
                        : 'hover:bg-soft'
                  }`}
                >
                  {d.getDate()}
                  <span
                    className={`size-1.5 rounded-full ${n === 0 ? '' : day === k ? 'bg-on-brand' : 'bg-brand-ink'}`}
                  />
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid content-start gap-5">
          {day !== null && (
            <Button look="plain" className="justify-self-start" onClick={() => setDay(null)}>
              {t.whole}
            </Button>
          )}
          <Loaded value={entries} error={error}>
            {() =>
              shown.length === 0 ? (
                <p className="text-muted text-lg">{t.emptyMonth}</p>
              ) : (
                <>
                  {shown.map((k) => (
                    <section key={k} className="grid gap-2">
                      <h3 className="text-lg font-bold">
                        {plainDay(k)}
                        {k === today && ` · ${t.today}`}
                      </h3>
                      {days.has(k) ? (
                        <ul className="divide-line border-line divide-y border-y">
                          {days.get(k)?.map((e) => (
                            <EntryRow key={e.id} entry={e}>
                              {edits && e.event?.editable && (
                                <div className="flex flex-wrap gap-2">
                                  <Button look="plain" onClick={() => setEditing(e)}>
                                    {t.edit}
                                    <span className="sr-only">: {e.title}</span>
                                  </Button>
                                  <Button look="plain" onClick={() => setRemoving(e)}>
                                    {t.remove}
                                    <span className="sr-only">: {e.title}</span>
                                  </Button>
                                </div>
                              )}
                            </EntryRow>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-muted">{t.emptyDay}</p>
                      )}
                    </section>
                  ))}
                </>
              )
            }
          </Loaded>
        </div>
      </div>

      {editing !== null && (
        <EventForm
          role={role}
          entry={editing === 'new' ? null : editing}
          day={day ?? today}
          onSaved={() => {
            setEditing(null);
            setVersion((v) => v + 1);
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <Confirm
          title={`${t.remove}: ${removing.title}`}
          detail={t.removeDetail}
          action={t.remove}
          onConfirm={async () => {
            await agenda.remove(removing.event?.id ?? '');
            setVersion((v) => v + 1);
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  );
}

const allowed: Record<Role, EventAudience[]> = {
  STUDENT: ['PERSONAL'],
  PARENT: [],
  TEACHER: ['PERSONAL', 'COURSE'],
  COORDINATOR: ['ALL', 'STAFF', 'COURSE', 'PERSONAL'],
};

function EventForm({
  role,
  entry,
  day,
  onSaved,
  onClose,
}: {
  role: Role;
  entry: Entry | null;
  day: string;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [mine] = useLoad(
    (signal) => (role === 'STUDENT' ? Promise.resolve([]) : courses.list('', signal)),
    'courses',
  );
  const [title, setTitle] = useState(entry?.title ?? '');
  const [at, setAt] = useState(entry ? toLocal(entry.at) : `${day}T09:00`);
  const [minutes, setMinutes] = useState(String(entry?.minutes ?? 60));
  const [url, setUrl] = useState(entry?.url ?? '');
  const [audience, setAudience] = useState<EventAudience>(
    entry?.event?.audience ?? allowed[role][0] ?? 'PERSONAL',
  );
  const [course, setCourse] = useState(entry?.course?.id ?? '');
  const options = Object.fromEntries((mine ?? []).map((c) => [c.id, c.title]));
  const inCourse = course || Object.keys(options)[0] || '';
  const form = useSubmit(async () => {
    await agenda.save(entry?.event?.id ?? null, {
      title,
      starts_at: fromLocal(at),
      minutes: Number(minutes),
      url,
      audience,
      course_id: audience === 'COURSE' ? inCourse || null : null,
    });
    onSaved();
  });
  return (
    <Dialog title={entry ? f.edit : f.create} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={f.title}
          value={title}
          maxLength={160}
          onChange={(e) => setTitle(e.target.value)}
          error={form.fields.title}
        />
        <Field
          label={f.at}
          type="datetime-local"
          value={at}
          onChange={(e) => setAt(e.target.value)}
          error={form.fields.starts_at}
        />
        <Field
          label={f.minutes}
          inputMode="numeric"
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          error={form.fields.minutes}
        />
        <Field
          label={f.url}
          hint={f.urlHint}
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          error={form.fields.url}
        />
        {allowed[role].length > 1 && (
          <Select
            label={f.audience}
            options={Object.fromEntries(allowed[role].map((a) => [a, t.who[a]]))}
            value={audience}
            onChange={(e) => setAudience(e.target.value as EventAudience)}
            error={form.fields.audience}
          />
        )}
        {audience === 'COURSE' && (
          <Select
            label={f.course}
            options={options}
            value={inCourse}
            onChange={(e) => setCourse(e.target.value)}
            error={form.fields.course_id}
          />
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {f.save}
          </Button>
          <Button look="plain" onClick={onClose}>
            {f.cancel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
