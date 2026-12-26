import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check as CheckIcon,
  ChevronRight,
  Database,
  type LucideIcon,
  MessageSquareText,
  TriangleAlert,
  Upload,
  Video,
} from 'lucide-react';
import { type ReactNode, useContext, useState } from 'react';

import { agenda, type Entry } from '../agenda/api';
import { texts as agendaTexts } from '../agenda/texts';
import { courses, type CourseSummary } from '../courses/api';
import { ago, soon, today as todayName } from '../dates';
import { grading } from '../grades/api';
import { asApiError } from '../http';
import type { Me } from '../institution/api';
import { menuOf } from '../institution/menus';
import { Classrooms } from '../kids/Classrooms';
import { notices } from '../notices/api';
import { useMay } from '../permissions';
import { TemplateContext, useSay } from '../template';
import { Bar } from '../ui/Bar';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { type Block, type BlockId, panel, type PanelData } from './api';
import { Board, Box, Row } from './Board';
import { Heat } from './Heat';
import { texts } from './texts';

const t = texts;
const DAY = 24 * 60 * 60 * 1000;
const PERIODS = [7, 30, 90, 180] as const;
const ORDER: BlockId[] = ['pending', 'courses', 'soon', 'help', 'visits', 'news', 'shortcuts'];
const WIDE: Partial<Record<BlockId, 2 | 3>> = { courses: 2, shortcuts: 3 };
const small =
  'border-line hover:bg-soft rounded-button inline-flex min-h-11 items-center justify-center gap-1.5 border-2 px-3.5 text-[15px] font-semibold no-underline disabled:opacity-50 lg:min-h-9';

/** Lo guardado, más las partes que se agregaron después de guardarlo. */
export const arranged = (saved: Block[] | null): Block[] => [
  ...(saved ?? []).filter((b) => ORDER.includes(b.id)),
  ...ORDER.filter((id) => !saved?.some((b) => b.id === id)).map((id) => ({ id, on: true })),
];

/** El panel del docente: lo que espera por él, sus cursos y a quién acompañar. */
export function TeacherPanel({ me }: { me: Me }) {
  const say = useSay();
  const [now] = useState(() => new Date());
  const [days, setDays] = useState<number>(30);
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const grades = useMay('grades.change');
  const sees = useMay('reports.view');
  const writes = useMay('bank.edit');
  const attends = useMay('attendance.take');

  const [queue, queueError] = useLoad(
    (signal) => (grades ? grading.queue(signal) : Promise.resolve([])),
    'queue',
  );
  const [data, dataError, setData] = useLoad(
    (signal) => (sees ? panel.get(signal) : Promise.resolve(null)),
    'panel',
  );
  const [mine, mineError] = useLoad((signal) => courses.list('', signal), 'courses');
  const [entries, entriesError] = useLoad(
    (signal) => agenda.between(now, new Date(now.getTime() + 30 * DAY), signal),
    'soon',
  );
  const [saved, , setSaved] = useLoad((signal) => panel.layout(signal), 'layout');

  const allowed = (id: BlockId) =>
    id === 'pending' ? grades || sees : id === 'help' || id === 'visits' ? sees : true;
  const layout = arranged(saved).filter((b) => allowed(b.id));
  const arrange = (blocks: Block[] | null) => {
    const before = saved;
    setSaved(blocks);
    setProblem(null);
    panel.arrange(blocks).catch((e: unknown) => {
      setSaved(before);
      setProblem(asApiError(e).message);
    });
  };

  const known = (!grades || queue !== null) && (!sees || data !== null);
  const waiting = (queue?.length ?? 0) + (data?.risk ?? 0);
  const [before, after] = t.waiting(waiting);

  const body: Record<BlockId, () => ReactNode> = {
    pending: () => (
      <Loaded value={known ? { queue, data } : null} error={queueError ?? dataError}>
        {() => (
          <Pending
            answers={queue?.filter((p) => p.kind === 'ANSWERS').length ?? 0}
            tasks={queue?.filter((p) => p.kind === 'TASK').length ?? 0}
            risk={data?.risk ?? 0}
          />
        )}
      </Loaded>
    ),
    courses: () => (
      <Loaded
        value={mine && (!sees || data) ? mine : null}
        error={mineError ?? (sees ? dataError : null)}
      >
        {(list) => <Courses list={list} data={data} />}
      </Loaded>
    ),
    soon: () => (
      <Loaded value={entries} error={entriesError}>
        {(list) => <Soon list={list} now={now} />}
      </Loaded>
    ),
    help: () => (
      <Loaded value={data} error={dataError}>
        {(shown) => <Help data={shown} onChange={setData} />}
      </Loaded>
    ),
    visits: () => <Heat days={days} />,
    news: () => <News />,
    shortcuts: () => <Shortcuts me={me} />,
  };

  return (
    <div className="grid gap-4">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <p className="text-muted">{todayName(now)}</p>
          <h1 className="text-4xl leading-tight font-semibold break-words">
            {t.greeting(now.getHours())}, {me.first_name}
          </h1>
          <p>
            {known &&
              (waiting === 0 ? (
                t.clear
              ) : (
                <>
                  {before} <b>{waiting}</b> {after}
                </>
              ))}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 max-sm:w-full">
          {sees && (
            <div
              role="group"
              aria-label={t.period}
              className="bg-soft flex rounded-lg p-[5px] max-sm:w-full"
            >
              {PERIODS.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={days === p}
                  onClick={() => setDays(p)}
                  className={`min-h-11 rounded-lg px-1 font-semibold whitespace-nowrap max-sm:flex-1 max-sm:text-[15px] sm:px-5 ${
                    days === p ? 'bg-frame text-frame-ink' : ''
                  }`}
                >
                  {t.periods[p]}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            aria-expanded={editing}
            onClick={() => setEditing(!editing)}
            className={small}
          >
            {editing ? t.done : t.customize}
          </button>
        </div>
      </header>
      {problem && <Notice>{problem}</Notice>}
      {editing && <Arrange blocks={layout} onChange={arrange} />}
      <Figures
        items={[
          grades && {
            to: '/por-calificar',
            icon: Upload,
            text: t.figures.queue,
            value: queue?.length,
          },
          {
            to: '/cursos',
            icon: BookOpen,
            text: [
              t.figures.courses[0],
              data ? t.figures.students(data.students) : t.figures.courses[1],
            ] as const,
            value: mine?.filter((c) => c.published).length,
          },
          sees && {
            to: '/alumnos',
            icon: TriangleAlert,
            text: t.figures.risk,
            value: data?.risk,
          },
          {
            to: '/calendario',
            icon: Video,
            text: t.figures.classes,
            value: entries?.filter((e) => e.kind === 'CLASS' && !e.cancelled).length,
          },
          sees &&
            writes && {
              to: '/banco',
              icon: Database,
              text: t.figures.questions,
              value: data?.questions,
            },
        ].filter((f) => f !== false)}
      />
      {attends && <Classrooms />}
      <Board>
        {layout
          .filter((b) => b.on)
          .map(({ id }) => (
            <Box key={id} title={say(t.blocks[id])} wide={WIDE[id] ?? 1}>
              {body[id]()}
            </Box>
          ))}
      </Board>
    </div>
  );
}

function Figures({
  items,
}: {
  items: {
    to: string;
    icon: LucideIcon;
    text: readonly [string, string];
    value: number | undefined;
  }[];
}) {
  const say = useSay();
  return (
    <ul
      aria-label={t.figures.label}
      className="border-line bg-line grid auto-cols-fr grid-cols-2 gap-px overflow-hidden rounded-2xl border md:grid-cols-3 xl:grid-flow-col xl:grid-cols-none"
    >
      {items.map(({ to, icon: Icon, text: [name, detail], value }) => (
        <li key={to} className="bg-page grid">
          <Link
            to={to}
            className="hover:bg-soft grid content-start gap-1 p-3 no-underline sm:px-4 sm:py-3.5"
          >
            <span className="text-muted flex items-center gap-2 text-[15px] leading-tight font-medium">
              <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.8} />
              {say(name)}
            </span>
            <b className="text-2xl leading-tight font-bold tabular-nums sm:text-[1.8125rem]">
              {value ?? '—'}
            </b>
            <span className="text-muted text-[15px] leading-tight">{say(detail)}</span>
          </Link>
        </li>
      ))}
      {/* Con un número impar, la última casilla del teléfono no queda del color de la línea */}
      {items.length % 2 === 1 && <li aria-hidden="true" className="bg-page xl:hidden" />}
    </ul>
  );
}

function Arrange({
  blocks,
  onChange,
}: {
  blocks: Block[];
  onChange: (next: Block[] | null) => void;
}) {
  const say = useSay();
  const move = (at: number, step: number) => {
    const next = [...blocks];
    const [one] = next.splice(at, 1);
    if (one) next.splice(at + step, 0, one);
    onChange(next);
  };
  return (
    <section className="border-line bg-surface grid gap-3 rounded-2xl border p-5">
      <h2 className="text-xl font-semibold">{t.arrange}</h2>
      <ul className="grid gap-x-6 gap-y-0.5 sm:grid-cols-2 lg:grid-cols-3">
        {blocks.map((b, i) => {
          const name = say(t.blocks[b.id]);
          return (
            <li key={b.id} className="flex items-center gap-1">
              <label className="flex min-h-11 flex-1 items-center gap-3">
                <input
                  type="checkbox"
                  checked={b.on}
                  onChange={() =>
                    onChange(blocks.map((x) => (x.id === b.id ? { ...x, on: !x.on } : x)))
                  }
                  className="accent-brand size-5.5 shrink-0"
                />
                {name}
              </label>
              <button
                type="button"
                aria-label={t.up(name)}
                disabled={i === 0}
                onClick={() => move(i, -1)}
                className="hover:bg-soft grid size-11 place-items-center rounded-lg disabled:opacity-30"
              >
                <ArrowUp aria-hidden="true" className="size-5" />
              </button>
              <button
                type="button"
                aria-label={t.down(name)}
                disabled={i === blocks.length - 1}
                onClick={() => move(i, 1)}
                className="hover:bg-soft grid size-11 place-items-center rounded-lg disabled:opacity-30"
              >
                <ArrowDown aria-hidden="true" className="size-5" />
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={() => onChange(null)}
        className={`${small} justify-self-start`}
      >
        {t.reset}
      </button>
    </section>
  );
}

function Pending({ answers, tasks, risk }: { answers: number; tasks: number; risk: number }) {
  const say = useSay();
  const lines = [
    { n: answers, text: t.pending.answers, to: '/por-calificar', icon: MessageSquareText },
    { n: tasks, text: t.pending.tasks, to: '/por-calificar', icon: Upload },
    { n: risk, text: t.pending.risk, to: '/alumnos', icon: TriangleAlert },
  ].filter((line) => line.n > 0);
  if (lines.length === 0)
    return (
      <p className="flex items-center gap-2">
        <CheckIcon aria-hidden="true" className="text-ok size-5" /> {t.pending.none}
      </p>
    );
  return (
    <ul className="grid gap-1.5">
      {lines.map(({ n, text, to, icon: Icon }) => (
        <li key={text(2)}>
          <Link
            to={to}
            className="hover:bg-soft -mx-1 grid grid-cols-[2.375rem_1fr_auto] items-center gap-3 rounded-lg px-1 py-1 leading-tight no-underline"
          >
            <span className="bg-soft grid size-9.5 place-items-center rounded-xl">
              <Icon aria-hidden="true" className="size-5" strokeWidth={1.8} />
            </span>
            <span>
              <b>{n}</b> {say(text(n))}
            </span>
            <ChevronRight aria-hidden="true" className="text-muted size-4" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Courses({ list, data }: { list: CourseSummary[]; data: PanelData | null }) {
  const say = useSay();
  if (list.length === 0) return <p className="text-muted">{say(t.courses.empty)}</p>;
  const cell = 'border-line border-t py-2.5 pr-3 align-middle';
  return (
    <div className="relative -mx-1 overflow-x-auto px-1">
      <table className="w-full text-left">
        <thead>
          <tr className="text-muted text-[15px]">
            {[t.courses.course, t.courses.students, t.courses.progress, t.courses.passing].map(
              (name) => (
                <th key={name} scope="col" className="pr-3 pb-2 font-medium">
                  {say(name)}
                </th>
              ),
            )}
            <th>
              <span className="sr-only">{t.courses.open}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {list.map((c) => {
            const facts = data?.courses.find((x) => x.id === c.id);
            return (
              <tr key={c.id}>
                <th scope="row" className={`${cell} min-w-32 font-bold break-words`}>
                  {c.title}
                  {!c.published && (
                    <span className="text-muted block text-[15px] font-normal">
                      {t.courses.draft}
                    </span>
                  )}
                </th>
                <td className={`${cell} tabular-nums`}>{facts?.students ?? c.students}</td>
                <td className={`${cell} min-w-28`}>
                  {facts ? (
                    <>
                      <Bar
                        label={`${say(t.courses.progress)}: ${c.title}`}
                        value={facts.progress}
                        max={100}
                      />
                      <span className="text-[15px] tabular-nums">{facts.progress}%</span>
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td className={`${cell} whitespace-nowrap tabular-nums`}>
                  {facts && facts.graded > 0 ? (
                    t.courses.of(facts.passing, facts.graded)
                  ) : (
                    <>
                      <span aria-hidden="true">—</span>
                      <span className="sr-only">{t.courses.noGrades}</span>
                    </>
                  )}
                </td>
                <td className={`${cell} pr-0 text-right`}>
                  <Link to={`/cursos/${c.id}`} className={small}>
                    {t.courses.open}
                    <span className="sr-only">: {c.title}</span>
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Soon({ list, now }: { list: Entry[]; now: Date }) {
  const week = now.getTime() + 7 * DAY;
  const next = list.filter((e) => !e.cancelled && new Date(e.at).getTime() < week).slice(0, 6);
  if (next.length === 0) return <p className="text-muted">{t.soon}</p>;
  return (
    <ul>
      {next.map((e) => (
        <Row
          key={e.id}
          title={
            e.path ? (
              <Link to={e.path} className="hover:underline">
                {e.title}
              </Link>
            ) : (
              e.title
            )
          }
          detail={`${agendaTexts.calendar.kinds[e.kind]} · ${soon(e.at)}${e.course ? ` · ${e.course.title}` : ''}`}
        />
      ))}
    </ul>
  );
}

function Help({ data, onChange }: { data: PanelData; onChange: (next: PanelData) => void }) {
  const sends = useMay('announcements.send');
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const keyOf = (h: PanelData['help'][number]) => `${h.course.id}:${h.id}`;
  const remind = async (who: PanelData['help'][number]) => {
    setBusy(keyOf(who));
    setProblem(null);
    try {
      await panel.remind(who.id, who.course.id);
      onChange({
        ...data,
        help: data.help.map((h) => (h === who ? { ...h, reminded: true } : h)),
      });
    } catch (e) {
      setProblem(asApiError(e).message);
    }
    setBusy(null);
  };
  if (data.help.length === 0) return <p className="text-muted">{t.help.none}</p>;
  return (
    <>
      {problem && <Notice>{problem}</Notice>}
      <ul>
        {data.help.map((h) => (
          <Row
            key={keyOf(h)}
            title={
              <Link to={`/alumnos/${h.id}`} className="text-brand-ink underline">
                {h.name}
              </Link>
            }
            detail={`${h.course.title} · ${h.reasons.map((r) => (r === 'AWAY' ? t.help.away(h.days) : t.help[r])).join(', ')}`}
          >
            {sends && (
              <button
                type="button"
                disabled={h.reminded || busy !== null}
                onClick={() => void remind(h)}
                className={small}
              >
                {h.reminded && <CheckIcon aria-hidden="true" className="size-4" />}
                {h.reminded ? t.help.reminded : t.help.remind}
                <span className="sr-only">: {h.name}</span>
              </button>
            )}
          </Row>
        ))}
      </ul>
    </>
  );
}

function News() {
  const [list, error] = useLoad((signal) => notices.announcements(signal), 'news');
  return (
    <Loaded value={list} error={error}>
      {(all) =>
        all.length === 0 ? (
          <p className="text-muted">{t.news.none}</p>
        ) : (
          <ul>
            {all.slice(0, 3).map((a) => (
              <Row key={a.id} title={a.title} detail={`${a.course ?? t.news.all} · ${ago(a.at)}`} />
            ))}
          </ul>
        )
      }
    </Loaded>
  );
}

function Shortcuts({ me }: { me: Me }) {
  const template = useContext(TemplateContext);
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(46%,9.375rem),1fr))] gap-2">
      {menuOf(me, template)
        .filter((item) => item.path !== '/')
        .map(({ path, label, icon: Icon }) => (
          <li key={path} className="grid">
            <Link
              to={path}
              className="hover:outline-brand grid content-start justify-items-start gap-1.5 rounded-2xl px-3 py-3 leading-tight font-semibold no-underline outline-2 -outline-offset-2 outline-transparent"
            >
              <Icon aria-hidden="true" className="text-brand-ink size-6" strokeWidth={1.8} />
              {label}
            </Link>
          </li>
        ))}
    </ul>
  );
}
