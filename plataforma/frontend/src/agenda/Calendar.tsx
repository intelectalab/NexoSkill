import { Empty } from '../ui/Empty';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { type ReactNode, useContext, useState } from 'react';

import { plainDay, when } from '../dates';
import { asApiError } from '../http';
import type { Role } from '../institution/api';
import { useMay } from '../permissions';
import { useOpening } from '../router';
import { monthlyPayer, TemplateContext, useFeature, useSay } from '../template';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { agenda, type Entry, type EntryGroup } from './api';
import { Connect } from './Connect';
import { CreateDialog } from './CreateDialog';
import { byDay, dayKey, weekOf, weeksOf } from './days';
import { EntryDialog } from './EntryDialog';
import { EntryRow } from './EntryRow';
import { onDay, paint } from './look';
import { MonthGrid } from './MonthGrid';
import { texts as weekTexts } from './scheduleTexts';
import { texts } from './texts';

const t = texts.calendar;
type View = keyof typeof t.views;
type Doing =
  | { is: 'create'; day: string }
  | { is: 'edit' | 'copy' | 'see'; entry: Entry }
  | { is: 'move'; entry: Entry; to: string }
  | { is: 'connect' };

/** Con `child`, el de ese alumno, para su familia: se mira y no se cambia. */
export function Calendar({ role, child = null }: { role: Role; child?: string | null }) {
  const say = useSay();
  const today = dayKey(new Date());
  const [view, setView] = useState<View>('month');
  /** Un día dentro del mes o de la semana que se ve. */
  const [at, setAt] = useState(() => new Date());
  const [day, setDay] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [doing, setDoing] = useState<Doing | null>(null);
  const [hidden, setHidden] = useState<EntryGroup[]>([]);
  const [course, setCourse] = useState('');

  const cells = view === 'week' ? weekOf(at) : weeksOf(at.getFullYear(), at.getMonth());
  const from = cells[0] as Date;
  const end = new Date(from);
  end.setDate(from.getDate() + cells.length);
  const key = `${dayKey(from)}|${String(cells.length)}`;
  const [loaded, error] = useLoad(
    async (signal) => ({ key, list: await agenda.between(from, end, signal, child) }),
    `${key}|${String(version)}|${child ?? ''}`,
  );
  // Mientras llega otro mes no se muestra el anterior como si fuera ese
  const all = loaded?.key === key ? loaded.list : null;
  const shown = (all ?? []).filter(
    (e) => !hidden.includes(e.group) && (course === '' || e.course?.id === course),
  );
  const days = byDay(shown);
  const inView = (d: Date) => view === 'week' || d.getMonth() === at.getMonth();
  const inCourses = Object.fromEntries(
    (all ?? []).flatMap((e) => (e.course ? [[e.course.id, e.course.title]] : [])),
  ) as Record<string, string>;

  const edits = useMay('calendar.edit') && child === null;
  const sales = useFeature('sales');
  const payer = monthlyPayer(useContext(TemplateContext).level ?? 'SCHOOL');
  // Lo que se compra, o lo que se paga cada mes si le toca a quien mira
  const pays =
    role === 'PARENT'
      ? payer === 'FAMILY'
      : role === 'STUDENT'
        ? sales || payer === 'STUDENT'
        : role === 'COORDINATOR' && (sales || payer !== null);
  const timetable = useFeature('timetable');
  const mocks = useFeature('mocks');
  useOpening(edits, () => setDoing({ is: 'create', day: today }));
  const groups = (Object.keys(t.groups) as EntryGroup[]).filter((g) => g !== 'PAYMENT' || pays);

  const step = (n: number) => {
    setDay(null);
    setAt(
      view === 'week'
        ? new Date(at.getFullYear(), at.getMonth(), at.getDate() + 7 * n)
        : new Date(at.getFullYear(), at.getMonth() + n, 1),
    );
  };
  const refresh = () => {
    setDoing(null);
    setVersion((v) => v + 1);
  };
  const [problem, setProblem] = useState<string | null>(null);
  const move = async (entry: Entry, to: string) => {
    setProblem(null);
    if (entry.tells) return setDoing({ is: 'move', entry, to });
    try {
      await agenda.move(entry, to);
      refresh();
    } catch (e) {
      const { fields, message } = asApiError(e);
      setDoing(null);
      setProblem(fields.at ?? message);
    }
  };
  const list = (keys: string[]) =>
    keys.map((k) => (
      <section key={k} className="grid gap-2">
        <h2 className="text-lg font-bold">
          {plainDay(k)}
          {k === today && ` · ${t.today}`}
        </h2>
        {days.has(k) ? (
          <ul className="sheet divide-line divide-y">
            {days.get(k)?.map((e) => (
              <EntryRow
                key={e.id}
                entry={e}
                {...(e.movable || e.note !== null
                  ? { onOpen: () => setDoing({ is: 'see', entry: e }) }
                  : {})}
              />
            ))}
          </ul>
        ) : (
          <Empty>{t.emptyDay}</Empty>
        )}
      </section>
    ));
  const withThings = cells.filter((d) => inView(d) && days.has(dayKey(d))).map(dayKey);
  const name = say(
    view === 'week'
      ? spanOf(from, cells.at(-1) as Date)
      : new Intl.DateTimeFormat('es-PE', { month: 'long', year: 'numeric' }).format(at),
  );
  return (
    <section className="grid gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 aria-live="polite" className="text-3xl font-bold first-letter:uppercase">
            <span className="sr-only">{t.title}: </span>
            <span className="inline-block first-letter:uppercase">{name}</span>
          </h1>
          <div className="flex gap-1">
            <Step label={t.previous[view]} onClick={() => step(-1)}>
              <ChevronLeft aria-hidden="true" />
            </Step>
            <button
              type="button"
              onClick={() => {
                setAt(new Date());
                setDay(null);
              }}
              className="border-line hover:bg-soft min-h-11 rounded-xl border px-3 font-semibold"
            >
              {t.today}
            </button>
            <Step label={t.next[view]} onClick={() => step(1)}>
              <ChevronRight aria-hidden="true" />
            </Step>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label={t.view} className="border-line flex rounded-xl border p-1">
            {(Object.keys(t.views) as View[]).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => {
                  setView(v);
                  setDay(null);
                }}
                className={`min-h-10 rounded-lg px-3 font-semibold ${view === v ? 'bg-ink text-surface' : 'hover:bg-soft'}`}
              >
                {t.views[v]}
              </button>
            ))}
          </div>
          {child === null && (
            <Button
              look="plain"
              className="max-sm:px-3"
              onClick={() => setDoing({ is: 'connect' })}
            >
              {t.connect}
            </Button>
          )}
          {edits && (
            <Button
              className="max-sm:px-3"
              onClick={() => setDoing({ is: 'create', day: day ?? today })}
            >
              <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.create}
            </Button>
          )}
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <fieldset className="contents">
          <legend className="sr-only">{t.filter}</legend>
          {groups.map((g) => (
            <label
              key={g}
              className="flex min-h-11 cursor-pointer items-center gap-2 text-[0.9375rem]"
            >
              <input
                type="checkbox"
                checked={!hidden.includes(g)}
                onChange={(e) =>
                  setHidden(e.target.checked ? hidden.filter((x) => x !== g) : [...hidden, g])
                }
                className="accent-brand size-5"
              />
              <span className={`text-ink rounded-md px-2 py-0.5 font-semibold ${paint[g]}`}>
                {say(g === 'EXAM' && !mocks ? t.onlyExams : t.groups[g])}
              </span>
            </label>
          ))}
        </fieldset>
        {Object.keys(inCourses).length > 1 || course !== '' ? (
          <select
            aria-label={say(t.course)}
            value={course}
            onChange={(e) => setCourse(e.target.value)}
            className="border-muted bg-surface min-h-11 max-w-full min-w-0 rounded-xl border px-3"
          >
            <option value="">{say(t.allCourses)}</option>
            {Object.entries(inCourses).map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        ) : null}
        {timetable && (
          <Link to="/horario" className="text-brand-ink min-h-11 content-center font-semibold">
            {role === 'COORDINATOR' ? weekTexts.links : weekTexts.link}
          </Link>
        )}
      </div>
      {problem && <Notice>{problem}</Notice>}

      <Loaded value={all} error={error}>
        {() => (
          <>
            {view !== 'agenda' && (
              <MonthGrid
                cells={cells}
                month={view === 'week' ? null : at.getMonth()}
                days={days}
                day={day}
                today={today}
                onDay={(k) => setDay(day === k ? null : k)}
                onCreate={edits ? (k) => setDoing({ is: 'create', day: k }) : null}
                onOpen={(entry) => setDoing({ is: 'see', entry })}
                onMove={(entry, k) => void move(entry, onDay(entry, k))}
              />
            )}
            {view !== 'agenda' && (all ?? []).some((e) => e.movable) && (
              <p className="text-muted bg-soft hidden rounded-xl px-4 py-3 md:block">
                {say(t.hint)}
              </p>
            )}
            {day !== null ? (
              <div className="grid gap-4">
                {list([day])}
                {edits && (
                  <Button
                    look="plain"
                    className="justify-self-start"
                    onClick={() => setDoing({ is: 'create', day })}
                  >
                    {t.addOn}
                  </Button>
                )}
              </div>
            ) : withThings.length === 0 ? (
              <Empty>{t.empty[view]}</Empty>
            ) : (
              <div className={`grid gap-5 ${view === 'agenda' ? '' : 'md:hidden'}`}>
                {list(withThings)}
              </div>
            )}
          </>
        )}
      </Loaded>

      {(doing?.is === 'create' || doing?.is === 'edit' || doing?.is === 'copy') && (
        <CreateDialog
          role={role}
          day={doing.is === 'create' ? doing.day : dayKey(new Date(doing.entry.at))}
          entry={doing.is === 'create' ? null : doing.entry}
          copy={doing.is === 'copy'}
          onSaved={refresh}
          onClose={() => setDoing(null)}
        />
      )}
      {doing?.is === 'see' && (
        <EntryDialog
          entry={doing.entry}
          onEdit={() => setDoing({ is: 'edit', entry: doing.entry })}
          onDuplicate={() => setDoing({ is: 'copy', entry: doing.entry })}
          onMove={(to) => void move(doing.entry, to)}
          onChanged={refresh}
          onClose={() => setDoing(null)}
        />
      )}
      {doing?.is === 'move' && (
        <Confirm
          title={texts.entry.moving(doing.entry.title)}
          detail={`${texts.entry.before}: ${when(doing.entry.at)}. ${texts.entry.after}: ${when(doing.to)}. ${say(texts.entry.tells)}`}
          action={texts.entry.confirm}
          onConfirm={async () => {
            await agenda.move(doing.entry, doing.to);
            setVersion((v) => v + 1);
          }}
          onClose={() => setDoing(null)}
        />
      )}
      {doing?.is === 'connect' && <Connect onClose={() => setDoing(null)} />}
    </section>
  );
}

const range = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'long' });
/** «21 al 27 de diciembre», «28 de diciembre al 3 de enero». */
const spanOf = (from: Date, to: Date) =>
  `${from.getMonth() === to.getMonth() ? String(from.getDate()) : range.format(from)} al ${range.format(to)}`;

function Step({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="border-line hover:bg-soft grid size-11 place-items-center rounded-xl border"
    >
      {children}
    </button>
  );
}
