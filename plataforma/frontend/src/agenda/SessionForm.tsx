import { useRef, useState } from 'react';

import { plainDay } from '../dates';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { More } from '../ui/More';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { attendance, type CourseAttendance } from './api';
import { type LiveOption, type SessionInput, type SessionMode, sessions } from './sessions';
import { sessionTexts as t } from './sessionTexts';

const MODES: SessionMode[] = ['ROOM', 'OPEN', 'CARNET', 'LIVE', 'TEACHER'];
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
/** Corre una hora tantos minutos, sin pasar al día siguiente. */
const later = (time: string, by: number) => {
  const at = Math.max(0, Math.min(1439, minutes(time) + by));
  return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
};

/** Programar un día de asistencia, o cambiarlo. Llega lleno: con «Guardar cambios» ya sirve. */
export function SessionForm({
  courseId,
  sheet = null,
  onDone,
}: {
  courseId: string;
  /** La que se cambia. Null: una nueva. */
  sheet?: { id: string; dayFixed: boolean; session: SessionInput } | null;
  onDone: (next: CourseAttendance | null) => void;
}) {
  const [data, error] = useLoad((signal) => sessions.blank(courseId, signal), courseId);
  return (
    <section className="grid gap-5">
      <h2 className="text-2xl font-bold">{sheet ? t.changeHours : t.plan}</h2>
      <Loaded value={data} error={error}>
        {({ classes, ...blank }) => (
          <Form
            courseId={courseId}
            id={sheet?.id ?? null}
            dayFixed={sheet?.dayFixed ?? false}
            start={sheet?.session ?? blank}
            classes={classes}
            onDone={onDone}
          />
        )}
      </Loaded>
    </section>
  );
}

function Form({
  courseId,
  id,
  dayFixed,
  start,
  classes,
  onDone,
}: {
  courseId: string;
  id: string | null;
  /** Ya hay alumnos marcados. */
  dayFixed: boolean;
  start: SessionInput;
  classes: LiveOption[];
  onDone: (next: CourseAttendance | null) => void;
}) {
  const [s, setS] = useState(start);
  const [weeks, setWeeks] = useState('1');
  /** Las horas al empezar a cambiar la primera. */
  const before = useRef(start);
  const [removing, setRemoving] = useState(false);
  const form = useSubmit(async () =>
    onDone(
      id === null
        ? await sessions.plan(courseId, s, Number(weeks) || 1)
        : await sessions.change(id, s),
    ),
  );
  const set = (change: Partial<SessionInput>) => setS({ ...s, ...change });
  const live = s.mode === 'LIVE';
  // La clase que ya tenía esta sesión no viene entre las que están libres
  const all: LiveOption[] =
    start.item_id === null || classes.some((c) => c.item_id === start.item_id)
      ? classes
      : [
          {
            item_id: start.item_id,
            title: start.title ?? t.live,
            date: start.date,
            start: start.start,
            end: start.end,
            late: start.late ?? start.end,
          },
          ...classes,
        ];
  const options = dayFixed ? all.filter((c) => c.date === start.date) : all;
  const join = (c: LiveOption | undefined) =>
    c && {
      item_id: c.item_id,
      title: c.title,
      date: c.date,
      start: c.start,
      end: c.end,
      late: c.late,
    };
  const choose = (mode: SessionMode) =>
    set(
      mode === 'LIVE'
        ? { mode, ...join(options[0]) }
        : live
          ? { ...start, ...(start.mode === 'LIVE' && { item_id: null, title: null }), mode }
          : { mode },
    );
  const { fields } = form;

  return (
    <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
      <fieldset className="grid gap-2">
        <legend className="mb-2 font-semibold">{t.how}</legend>
        {MODES.filter((mode) => mode !== 'LIVE' || options.length > 0).map((mode) => (
          <label
            key={mode}
            className={`focus-within:outline-brand-ink flex cursor-pointer items-start gap-3 rounded-xl border-2 px-4 py-3 focus-within:outline-2 focus-within:outline-offset-2 ${s.mode === mode ? 'border-brand bg-soft' : 'border-line hover:bg-soft'}`}
          >
            <input
              type="radio"
              name="mode"
              className="accent-brand mt-1 size-5 shrink-0"
              checked={s.mode === mode}
              onChange={() => choose(mode)}
            />
            <span className="min-w-0">
              <b className="block">{t.modes[mode][0]}</b>
              <span className="text-muted">{t.modes[mode][1]}</span>
            </span>
          </label>
        ))}
        {fields.mode && <p className="text-bad">{fields.mode}</p>}
      </fieldset>
      {live ? (
        <Select
          label={t.live}
          hint={dayFixed ? t.dayFixed : t.liveHint}
          value={s.item_id ?? ''}
          options={Object.fromEntries(
            options.map((c) => [c.item_id, `${c.title} · ${plainDay(c.date)}`]),
          )}
          onChange={(e) => set({ ...join(options.find((c) => c.item_id === e.target.value)) })}
          error={fields.item_id}
        />
      ) : (
        <div className="max-w-xs">
          <Field
            label={t.day}
            type="date"
            readOnly={dayFixed}
            hint={dayFixed ? t.dayFixed : undefined}
            value={s.date}
            onChange={(e) => set({ date: e.target.value })}
            error={fields.date}
          />
        </div>
      )}
      {s.start && s.end && <p className="bg-soft rounded-xl px-4 py-3">{t.summary(s)}</p>}
      <More wrong={['start', 'end', 'late', 'weeks', 'title'].some((name) => name in fields)}>
        <div className="grid gap-5 sm:grid-cols-3">
          {!live && (
            <>
              <Field
                label={t.start}
                type="time"
                value={s.start}
                onFocus={() => {
                  before.current = s;
                }}
                onChange={(e) => {
                  const next = e.target.value;
                  const was = before.current;
                  if (!next || !was.start || !was.end) return set({ start: next });
                  // Las otras dos horas acompañan: la clase dura lo mismo. Se cuenta desde lo que había, no desde cada tecla
                  const by = minutes(next) - minutes(was.start);
                  set({
                    start: next,
                    end: later(was.end, by),
                    late: was.late === null ? null : later(was.late, by),
                  });
                }}
                error={fields.start}
              />
              <Field
                label={t.end}
                type="time"
                value={s.end}
                onChange={(e) => set({ end: e.target.value })}
                error={fields.end}
              />
            </>
          )}
          <Field
            label={t.late}
            hint={t.lateHint}
            type="time"
            value={s.late ?? ''}
            onChange={(e) => set({ late: e.target.value || null })}
            error={fields.late}
          />
        </div>
        {id === null && !live && (
          <div className="max-w-xs">
            <Field
              label={t.weeks}
              hint={t.weeksHint}
              type="number"
              min={1}
              max={30}
              value={weeks}
              onChange={(e) => setWeeks(e.target.value)}
              error={fields.weeks}
            />
          </div>
        )}
        <Field
          label={t.title}
          hint={t.titleHint}
          maxLength={120}
          value={s.title ?? ''}
          onChange={(e) => set({ title: e.target.value || null })}
          error={fields.title}
        />
      </More>
      {form.message && <Notice>{form.message}</Notice>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={form.busy}>
          {t.save}
        </Button>
        <Button look="plain" onClick={() => onDone(null)}>
          {t.cancel}
        </Button>
        {id !== null && (
          <Button look="plain" onClick={() => setRemoving(true)}>
            {t.remove}
          </Button>
        )}
      </div>
      {removing && id !== null && (
        <Confirm
          title={t.remove}
          detail={t.removeDetail}
          action={t.remove}
          onConfirm={async () => onDone(await attendance.remove(id))}
          onClose={() => setRemoving(false)}
        />
      )}
    </form>
  );
}
