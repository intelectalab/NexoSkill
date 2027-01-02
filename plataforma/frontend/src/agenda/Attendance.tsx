import { ScanButton } from '../cards/ScanButton';
import { Empty } from '../ui/Empty';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';

import { plainDay, when } from '../dates';
import { asApiError } from '../http';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { HowToButton } from '../institution/HowTo';
import { toolGuides } from '../institution/itemGuides';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { AttendanceTable } from '../reports/AttendanceTable';
import { useStanding } from '../reports/Standing';
import { attendance, type CourseAttendance, type Excuse, type Mark, type Sheet } from './api';
import { RoomScreen } from './RoomScreen';
import { SessionForm } from './SessionForm';
import { sessionTexts as st } from './sessionTexts';
import { texts } from './texts';

const t = texts.attendance;
const list = 'divide-line border-line divide-y border-y';
const row = 'flex flex-wrap items-center gap-3 px-2 py-3';

type Open = { sheet: string } | { class: string | null };
type Row = CourseAttendance['sheets'][number];
/** Lo que se ve de las que vienen: programar todo el ciclo no llena la pantalla. */
const FEW = 5;

/** La pestaña «Asistencia» de un curso. */
export function Attendance({ courseId }: { courseId: string }) {
  const [data, error, setData] = useLoad((signal) => attendance.course(courseId, signal), courseId);
  const [open, setOpen] = useState<Open | null>(null);
  const [planning, setPlanning] = useState<Row | 'new' | null>(null);

  if (planning !== null)
    return (
      <SessionForm
        courseId={courseId}
        sheet={planning === 'new' ? null : asInput(planning)}
        onDone={(next) => {
          if (next) setData(next);
          setPlanning(null);
        }}
      />
    );
  if (open !== null)
    return (
      <TakeAttendance
        courseId={courseId}
        open={open}
        onDone={(next) => {
          if (next) setData(next);
          setOpen(null);
        }}
        onChange={(row) => {
          setOpen(null);
          setPlanning(row);
        }}
      />
    );
  return (
    <Loaded value={data} error={error}>
      {({ sheets, students, classes, excuses }) => {
        const past = sheets.filter((s) => s.session === null || s.session.state === 'ENDED');
        return students.length === 0 && sheets.length === 0 ? (
          <Empty>{t.noStudents}</Empty>
        ) : (
          <div className="grid gap-8">
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={() => setOpen({ class: null })}>{t.take}</Button>
              <Button look="plain" onClick={() => setPlanning('new')}>
                {st.plan}
              </Button>
              {sheets.some((s) => s.session?.mode === 'CARNET' && s.session.state !== 'ENDED') && (
                <ScanButton />
              )}
              <HowToButton guide={toolGuides.attendance} name={st.plan} />
            </div>
            <Coming
              sheets={sheets.filter((s) => s.session !== null && s.session.state !== 'ENDED')}
              onOpen={(id) => setOpen({ sheet: id })}
              onChange={setPlanning}
            />
            <Excuses all={excuses} onDone={setData} />
            {classes.length > 0 && (
              <section className="grid gap-3">
                <h2 className="text-2xl font-bold">{t.pending}</h2>
                <ul className={list}>
                  {classes.map((c) => (
                    <li key={c.item_id} className={row}>
                      <div className="min-w-0 flex-1 basis-48">
                        <p className="font-semibold break-words">{c.title}</p>
                        <p className="text-muted text-[0.9375rem]">{when(c.at)}</p>
                      </div>
                      <Button
                        look="plain"
                        aria-label={t.takeFor(c.title)}
                        onClick={() => setOpen({ class: c.item_id })}
                      >
                        {t.take}
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section className="grid gap-3">
              <h2 className="text-2xl font-bold">{t.sheets}</h2>
              {past.length === 0 ? (
                <Empty>{t.noSheets}</Empty>
              ) : (
                <ul className={list}>
                  {past.map((s) => (
                    <li key={s.id} className={row}>
                      <div className="min-w-0 flex-1 basis-48">
                        <p className="font-semibold break-words">
                          {plainDay(s.date)}
                          {s.title && ` · ${s.title}`}
                        </p>
                        <p className="text-muted text-[0.9375rem]">
                          {s.session && `${st.hours(s.session)} · `}
                          {s.session && hasNone(s.counts) ? st.noMarks : t.counts(s.counts)}
                        </p>
                      </div>
                      <Button look="plain" onClick={() => setOpen({ sheet: s.id })}>
                        {t.open}
                        <span className="sr-only">
                          {' '}
                          {plainDay(s.date)} {s.title}
                        </span>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {past.length > 0 && (
              <AttendanceTable
                courseId={courseId}
                version={JSON.stringify(past.map((s) => [s.id, s.counts]))}
              />
            )}
          </div>
        );
      }}
    </Loaded>
  );
}

const hasNone = (c: CourseAttendance['sheets'][number]['counts']) =>
  c.PRESENT + c.LATE + c.ABSENT + c.EXCUSED === 0;
const NONE = { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0, percent: null };
const asInput = ({ id, date, title, item_id, session, day_fixed }: Omit<Row, 'counts'>) =>
  session && { id, dayFixed: day_fixed, session: { ...session, date, title, item_id } };

/** Las sesiones con hora que están abiertas o por venir, primero la más cercana. */
function Coming({
  sheets,
  onOpen,
  onChange,
}: {
  sheets: Row[];
  onOpen: (id: string) => void;
  onChange: (row: Row) => void;
}) {
  const [all, setAll] = useState(false);
  const [showing, setShowing] = useState<string | null>(null);
  if (sheets.length === 0) return null;
  const key = (s: Row) => `${s.date} ${s.session?.start ?? ''}`;
  const sorted = [...sheets].sort((a, b) => key(a).localeCompare(key(b)));
  return (
    <section className="grid gap-3">
      <h2 className="text-2xl font-bold">{st.coming}</h2>
      <ul className={list}>
        {sorted.slice(0, all ? undefined : FEW).map((s) => {
          if (s.session === null) return null;
          const { mode, state } = s.session;
          const name = `${plainDay(s.date)}${s.title ? ` · ${s.title}` : ''}`;
          return (
            <li key={s.id} className={row}>
              <div className="min-w-0 flex-1 basis-48">
                <p className="font-semibold break-words">{name}</p>
                <p className="text-muted text-[0.9375rem]">
                  {st.hours(s.session)} · {st.modes[mode][0]}
                </p>
                {state === 'OPEN' && (
                  <p className="text-ok text-[0.9375rem] font-semibold">
                    {st.states.OPEN}
                    {mode !== 'TEACHER' && ` · ${t.counts(s.counts)}`}
                  </p>
                )}
              </div>
              {mode === 'ROOM' && state === 'OPEN' && (
                <Button aria-label={st.of(st.show, name)} onClick={() => setShowing(s.id)}>
                  {st.show}
                </Button>
              )}
              {state === 'OPEN' && (
                <Button
                  look="plain"
                  aria-label={st.of(mode === 'TEACHER' ? t.take : st.who, name)}
                  onClick={() => onOpen(s.id)}
                >
                  {mode === 'TEACHER' ? t.take : st.who}
                </Button>
              )}
              <Button look="plain" aria-label={st.of(st.change, name)} onClick={() => onChange(s)}>
                {st.change}
              </Button>
            </li>
          );
        })}
      </ul>
      {!all && sorted.length > FEW && (
        <Button look="plain" className="justify-self-start" onClick={() => setAll(true)}>
          {st.all(sorted.length)}
        </Button>
      )}
      {showing && <RoomScreen sheetId={showing} onClose={() => setShowing(null)} />}
    </section>
  );
}

/** Lo que mandaron las familias. Hasta que el docente decida, sigue siendo una falta. */
function Excuses({ all, onDone }: { all: Excuse[]; onDone: (next: CourseAttendance) => void }) {
  const [problem, setProblem] = useState<string | null>(null);
  if (all.length === 0) return null;
  const decide = (e: Excuse, accept: boolean) => {
    setProblem(null);
    attendance
      .decide(e, accept)
      .then(onDone, (error: unknown) => setProblem(asApiError(error).message));
  };
  return (
    <section className="grid gap-3">
      <h2 className="text-2xl font-bold">{t.excuses}</h2>
      {problem && <Notice>{problem}</Notice>}
      <ul className={list}>
        {all.map((e) => (
          <li key={`${e.sheet_id}/${e.student_id}`} className={row}>
            <div className="min-w-0 flex-1 basis-60">
              <p className="font-semibold break-words">{e.student}</p>
              <p className="text-muted text-[0.9375rem]">{t.excuseOn(plainDay(e.date))}</p>
              <p className="break-words">{e.reason}</p>
            </div>
            <Button aria-label={`${t.accept}: ${e.student}`} onClick={() => decide(e, true)}>
              {t.accept}
            </Button>
            <Button
              look="plain"
              aria-label={`${t.reject}: ${e.student}`}
              onClick={() => decide(e, false)}
            >
              {t.reject}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function TakeAttendance({
  courseId,
  open,
  onDone,
  onChange,
}: {
  courseId: string;
  open: Open;
  onDone: (next: Awaited<ReturnType<typeof attendance.save>> | null) => void;
  onChange: (row: Row) => void;
}) {
  const [sheet, error, setSheet] = useLoad(
    (signal) =>
      'sheet' in open
        ? attendance.sheet(open.sheet, signal)
        : attendance.blank(courseId, open.class, signal),
    JSON.stringify(open),
  );
  const [removing, setRemoving] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const standing = useStanding(courseId);
  const form = useSubmit(async () => {
    if (sheet === null) return;
    setProblem(null);
    const incomplete = sheet.students.filter(
      (s) => s.status === 'EXCUSED' && s.reason.trim() === '',
    );
    setMissing(incomplete.map((s) => s.id));
    if (incomplete.length > 0) return;
    try {
      onDone(await attendance.save(courseId, sheet));
    } catch (e) {
      const { fields, message } = asApiError(e);
      setProblem(Object.values(fields)[0] ?? message);
    }
  });
  const mark = (id: string, change: Partial<Sheet['students'][number]>) => {
    if (sheet)
      setSheet({
        ...sheet,
        students: sheet.students.map((s) => (s.id === id ? { ...s, ...change } : s)),
      });
  };

  return (
    <div className="grid gap-5">
      <button
        type="button"
        onClick={() => onDone(null)}
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {t.cancel}
      </button>
      <Loaded value={sheet} error={error}>
        {(s) => (
          <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
            <h2 className="text-2xl font-bold">{t.take}</h2>
            <div className="grid gap-5 sm:grid-cols-2">
              {s.session ? (
                <div className="grid content-start justify-items-start gap-1">
                  <p className="font-semibold">{plainDay(s.date)}</p>
                  <p className="text-muted">{st.hours(s.session)}</p>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...s,
                        id: s.id ?? '',
                        day_fixed: s.day_fixed ?? false,
                        counts: NONE,
                      })
                    }
                    className="text-brand-ink min-h-11 font-semibold"
                  >
                    {st.changeHours}
                  </button>
                </div>
              ) : (
                <Field
                  label={t.date}
                  type="date"
                  value={s.date}
                  onChange={(e) => setSheet({ ...s, date: e.target.value })}
                />
              )}
              <Field
                label={t.title}
                hint={t.titleHint}
                maxLength={120}
                value={s.title ?? ''}
                onChange={(e) => setSheet({ ...s, title: e.target.value })}
              />
            </div>
            {s.session && s.session.mode !== 'TEACHER' && (
              <p className="bg-soft rounded-xl px-4 py-3">
                {s.session.state !== 'ENDED'
                  ? st.openNote
                  : s.untouched
                    ? st.nobody
                    : st.closedNote}
              </p>
            )}
            {s.id === null && s.item_id !== null && (
              <p className="bg-soft rounded-xl px-4 py-3">{t.suggested}</p>
            )}
            <ul className={list}>
              {s.students.map((p) => (
                <li key={p.id} className="grid gap-2 px-2 py-3">
                  <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <legend className="contents">
                      <span className="min-w-0 flex-1 basis-48 font-semibold break-words">
                        {p.name}
                        {standing(p.id) !== '' && (
                          <span className="text-muted block text-[0.9375rem] font-normal">
                            {standing(p.id)}
                          </span>
                        )}
                        {p.joined_at && (
                          <span className="text-muted block text-[0.9375rem] font-normal">
                            {t.joined(p.joined_at)}
                          </span>
                        )}
                      </span>
                    </legend>
                    <div className="grid w-full grid-cols-2 gap-1 sm:w-auto sm:grid-cols-4">
                      {(Object.entries(t.marks) as [Mark, string][]).map(([value, label]) => (
                        <label
                          key={value}
                          className={`focus-within:outline-brand-ink grid min-h-11 cursor-pointer place-items-center rounded-full border-2 px-3 text-[0.9375rem] font-semibold focus-within:outline-2 focus-within:outline-offset-2 ${
                            p.status === value
                              ? 'bg-brand text-on-brand border-transparent'
                              : 'border-line hover:bg-soft'
                          }`}
                        >
                          <input
                            type="radio"
                            name={p.id}
                            className="sr-only"
                            checked={p.status === value}
                            onChange={() => mark(p.id, { status: value })}
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  {p.status === 'EXCUSED' && (
                    <Field
                      label={t.reasonFor(p.name)}
                      maxLength={200}
                      value={p.reason}
                      onChange={(e) => mark(p.id, { reason: e.target.value })}
                      error={
                        missing.includes(p.id) && p.reason.trim() === ''
                          ? t.reasonMissing
                          : undefined
                      }
                    />
                  )}
                </li>
              ))}
            </ul>
            {problem && <Notice>{problem}</Notice>}
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={form.busy}>
                {t.save}
              </Button>
              {s.id !== null && (
                <Button look="plain" onClick={() => setRemoving(true)}>
                  {t.remove}
                </Button>
              )}
            </div>
            {removing && s.id !== null && (
              <Confirm
                title={t.remove}
                detail={t.removeDetail}
                action={t.remove}
                onConfirm={async () => onDone(await attendance.remove(s.id ?? ''))}
                onClose={() => setRemoving(false)}
              />
            )}
          </form>
        )}
      </Loaded>
    </div>
  );
}

/** Lo que ve el alumno dentro de su curso. Sin listas pasadas no aparece. */
export function MyAttendance({ courseId }: { courseId: string }) {
  const [mine] = useLoad((signal) => attendance.mine(courseId, signal), courseId);
  if (mine === null || mine.days.length === 0) return null;
  return (
    <section className="border-line bg-surface grid gap-2 rounded-2xl border p-5">
      <h2 className="text-xl font-bold">{t.mine}</h2>
      <p>{t.mineCounts(mine.counts)}</p>
      <details>
        <summary className="text-brand-ink min-h-11 cursor-pointer content-center font-semibold">
          {t.detail}
        </summary>
        <ul className="divide-line divide-y">
          {mine.days.map((d) => (
            <li key={d.id} className="flex flex-wrap justify-between gap-x-4 py-2">
              <span className="break-words">
                {plainDay(d.date)}
                {d.title && ` · ${d.title}`}
              </span>
              <span className={d.status === 'ABSENT' ? 'text-warn font-semibold' : 'font-semibold'}>
                {t.marks[d.status]}
                {d.reason && `: ${d.reason}`}
              </span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
