import { useState } from 'react';

import { type Block, timetable } from '../../agenda/schedule';
import { texts as agenda } from '../../agenda/scheduleTexts';
import { BlockForm } from '../../agenda/Timetable';
import { CourseReminders } from '../../notices/Reminders';
import { useMay } from '../../permissions';
import { useFeature, useSay } from '../../template';
import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Confirm } from '../../ui/Confirm';
import { Field } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { Select } from '../../ui/Select';
import { useLoad } from '../../ui/useLoad';
import type { Draft } from '../api';
import { NumberField, Pair } from './controls';
import { texts } from './texts';
import type { StepProps, Values } from './values';

const t = texts.dates;

export function Dates({ course, v, set, fields }: StepProps) {
  const say = useSay();
  const [noEnd, setNoEnd] = useState(v.access_days !== '');
  const times = useFeature('timetable');
  const plans = useMay('calendar.edit');
  const day = (name: 'starts_on' | 'ends_on' | 'enroll_from' | 'enroll_until', label: string) => (
    <Field
      label={label}
      type="date"
      value={v[name]}
      onChange={(e) => set({ [name]: e.target.value })}
      error={fields[name]}
    />
  );
  return (
    <>
      <Pair>
        {day('starts_on', t.starts)}
        {noEnd ? (
          <NumberField
            label={t.days}
            min={1}
            max={3650}
            value={v.access_days}
            onChange={(access_days) => set({ access_days })}
            error={fields.access_days}
          />
        ) : (
          day('ends_on', t.ends)
        )}
        {day('enroll_from', t.from)}
        {day('enroll_until', t.until)}
      </Pair>
      <Check
        checked={noEnd}
        onChange={(e) => {
          setNoEnd(e.target.checked);
          set(e.target.checked ? { access_days: '90', ends_on: '' } : { access_days: '' });
        }}
      >
        {t.noEnd}
      </Check>
      {times && plans && <Times course={course} />}
      {!noEnd && (
        <Pair>
          <Select
            label={say(t.after)}
            options={t.afterOptions}
            value={v.after_end}
            onChange={(e) => set({ after_end: e.target.value as Values['after_end'] })}
            error={fields.after_end}
          />
          {v.after_end === 'DAYS' && (
            <NumberField
              label={t.afterDays}
              min={1}
              max={3650}
              value={v.after_days}
              onChange={(after_days) => set({ after_days })}
              error={fields.after_days}
            />
          )}
        </Pair>
      )}
      <CourseReminders courseId={course.id} />
      <p className="bg-brand-tint rounded-xl p-4">
        {say(t.calendar)} {t.now}
      </p>
    </>
  );
}

/** Los días y horas de sus clases. Son los mismos bloques del horario de quien lo dicta. */
function Times({ course }: { course: Draft }) {
  const say = useSay();
  // La administración arma el horario de otra persona; quien enseña, el suyo
  const people = course.can_choose_teachers ? (course.teachers ?? []) : null;
  const [version, setVersion] = useState(0);
  const [blocks, error] = useLoad<(Block & { of: string | null })[]>(
    async (signal) =>
      (
        await Promise.all(
          (people?.map((p) => p.id) ?? [null]).map(async (of) =>
            (await timetable.week(of, signal)).map((b) => ({ ...b, of })),
          ),
        )
      )
        .flat()
        .filter((b) => b.course_id === course.id)
        .sort((a, b) => a.weekday - b.weekday || a.starts.localeCompare(b.starts)),
    [version, ...(people ?? []).map((p) => p.id)].join(),
  );
  const [open, setOpen] = useState<{ of: string | null; block: Block | null } | null>(null);
  const [removing, setRemoving] = useState<Block | null>(null);
  const [whose, setWhose] = useState('');
  const teacher = people === null ? null : (people.find((p) => p.id === whose) ?? people[0])?.id;
  const done = () => {
    setOpen(null);
    setVersion(version + 1);
  };
  return (
    <div role="group" aria-label={t.times} className="grid justify-items-start gap-3">
      <p className="font-semibold">{t.times}</p>
      {error && <Notice>{error}</Notice>}
      {blocks?.length === 0 && <p className="text-muted">{t.times0}</p>}
      {blocks !== null && blocks.length > 0 && (
        <ul className="grid w-full gap-2">
          {blocks.map((b) => {
            const name = `${agenda.days[b.weekday - 1] ?? ''}, ${agenda.range(b.starts, b.ends)}`;
            return (
              <li key={b.id} className="grid">
                <button
                  type="button"
                  aria-label={t.editTime(name)}
                  onClick={() => setOpen({ of: b.of, block: b })}
                  className="border-line hover:bg-soft flex min-h-12 flex-wrap items-center gap-x-3 rounded-xl border px-4 py-2 text-left"
                >
                  <span className="font-semibold">{name}</span>
                  <span className="text-muted">
                    {[b.room, b.campus, people && people.length > 1 && b.teacher]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {teacher === undefined ? (
        <p className="text-muted">{say(t.needTeacher)}</p>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          {people !== null && people.length > 1 && (
            <Select
              label={say(t.whose)}
              options={Object.fromEntries(
                people.map((p) => [p.id, `${p.first_name} ${p.last_name}`]),
              )}
              value={teacher ?? ''}
              onChange={(e) => setWhose(e.target.value)}
            />
          )}
          <Button look="plain" onClick={() => setOpen({ of: teacher, block: null })}>
            + {t.addTime}
          </Button>
        </div>
      )}
      {open && (
        <BlockForm
          teacher={open.of}
          only={{ id: course.id, title: course.title }}
          block={open.block}
          weekday={open.block?.weekday ?? 1}
          after={[]}
          onSaved={done}
          onRemove={(b) => {
            setOpen(null);
            setRemoving(b);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {removing && (
        <Confirm
          title={agenda.removeTitle(removing.name)}
          detail={agenda.removeDetail}
          action={agenda.remove}
          onConfirm={async () => {
            await timetable.remove(removing.id);
            done();
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
}
