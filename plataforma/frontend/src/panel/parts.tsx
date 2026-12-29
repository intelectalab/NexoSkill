import {
  ArrowUpRight,
  ArrowDown,
  ArrowUp,
  Check as CheckIcon,
  ChevronRight,
  type LucideIcon,
} from 'lucide-react';
import { type ReactNode, useContext, useState } from 'react';

import type { Entry } from '../agenda/api';
import { texts as agendaTexts } from '../agenda/texts';
import type { CourseSummary } from '../courses/api';
import { ago, soon, today as todayName } from '../dates';
import { asApiError } from '../http';
import type { Me } from '../institution/api';
import { menuOf } from '../institution/menus';
import { notices } from '../notices/api';
import { useMay } from '../permissions';
import { LatestNews } from '../support/news';
import { TemplateContext, useSay } from '../template';
import { Bar } from '../ui/Bar';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { type Block, type BlockId, panel, type PanelData, type Trend } from './api';
import { Board, Box, Row } from './Board';
import { Change } from './Chart';
import type { Garden } from './garden';
import { texts } from './texts';

const t = texts;
export const DAY = 24 * 60 * 60 * 1000;
const PERIODS = [7, 30, 90, 180] as const;
export const small =
  'border-line bg-surface hover:bg-soft rounded-button inline-flex min-h-11 items-center justify-center gap-1.5 border-2 px-3.5 text-[0.9375rem] font-semibold no-underline disabled:opacity-50 lg:min-h-9';

export interface Figure {
  to: string;
  icon: LucideIcon;
  text: readonly [string, string];
  value: number | string | undefined;
  /** De cuántos. */
  of?: number | undefined;
  /** En vez del detalle, cuánto cambió. */
  trend?: Trend | undefined;
}

/** Lo guardado, más las partes que se agregaron después de guardarlo. */
export const arranged = (
  saved: Block[] | null,
  order: BlockId[],
  hidden: BlockId[] = [],
): Block[] => [
  ...(saved ?? []).filter((b) => order.includes(b.id)),
  ...order
    .filter((id) => !saved?.some((b) => b.id === id))
    .map((id) => ({ id, on: !hidden.includes(id) })),
];

const WIDE: Partial<Record<BlockId, 2 | 3>> = {
  courses: 2,
  income: 2,
  enrollments: 2,
  shortcuts: 3,
};

/** El encabezado, las cifras y las cajas, en el orden que eligió cada quien. */
export function PanelPage({
  me,
  waiting,
  days,
  onDays,
  order,
  hidden,
  allowed,
  figures,
  children,
  body,
  garden = null,
}: {
  me: Me;
  /** Cuánto espera. Null mientras carga. */
  waiting: number | null;
  days: number;
  /** Sin esto no se elige el periodo. */
  onDays: ((days: number) => void) | null;
  order: BlockId[];
  /** Las que empiezan apagadas. */
  hidden?: BlockId[];
  allowed: (id: BlockId) => boolean;
  figures: Figure[];
  children?: ReactNode;
  body: Partial<Record<BlockId, () => ReactNode>>;
  /** En un jardín: con sus cifras y sus cajas por delante, y lo demás apagado hasta que lo enciendan. */
  garden?: Garden | null;
}) {
  const say = useSay();
  const [now] = useState(() => new Date());
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, , setSaved] = useLoad((signal) => panel.layout(signal), 'layout');
  const first = garden?.first ?? [];
  const rest = order.filter((id) => !first.includes(id));
  const layout = arranged(saved, [...first, ...rest], garden ? rest : hidden).filter(
    (b) => first.includes(b.id) || allowed(b.id),
  );
  const parts = { ...body, ...garden?.body };
  const arrange = (blocks: Block[] | null) => {
    const before = saved;
    setSaved(blocks);
    setProblem(null);
    panel.arrange(blocks).catch((e: unknown) => {
      setSaved(before);
      setProblem(asApiError(e).message);
    });
  };
  const [before, after] = t.waiting(waiting ?? 0);

  return (
    <div className="grid gap-4">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <p className="text-muted">{todayName(now)}</p>
          <h1 className="text-4xl leading-tight font-semibold break-words">
            {t.greeting(now.getHours())}, {me.first_name}
          </h1>
          <p>
            {garden === null &&
              waiting !== null &&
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
          {onDays && !garden && (
            <div
              role="group"
              aria-label={t.period}
              className="bg-soft rounded-button flex p-[5px] max-sm:w-full"
            >
              {PERIODS.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={days === p}
                  onClick={() => onDays(p)}
                  className={`rounded-button min-h-11 px-1 font-semibold whitespace-nowrap max-sm:flex-1 max-sm:text-[0.9375rem] sm:px-5 ${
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
      <LatestNews />
      {editing && <Arrange blocks={layout} onChange={arrange} />}
      <Figures items={garden?.figures ?? figures} />
      {!garden && children}
      <Board halves={garden !== null}>
        {layout
          .filter((b) => b.on)
          .map(({ id }) => (
            <Box
              key={id}
              title={(id === 'pending' && garden?.title) || say(t.blocks[id])}
              wide={WIDE[id] ?? 1}
            >
              {parts[id]?.()}
            </Box>
          ))}
      </Board>
      {garden && children}
    </div>
  );
}

export function Figures({ items }: { items: Figure[] }) {
  const say = useSay();
  return (
    <ul
      aria-label={t.figures.label}
      className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none"
    >
      {items.map(({ to, icon: Icon, text: [name, detail], value, of, trend }) => (
        <li key={name} className="grid max-md:last:odd:col-span-2">
          <Link
            to={to}
            className="border-line bg-surface hover:border-brand-ink group grid grid-rows-[auto_auto_1fr] gap-1.5 rounded-2xl border p-4 no-underline"
          >
            <span className="flex min-h-10 items-start justify-between gap-2">
              <span className="text-muted text-[0.9375rem] leading-tight font-medium">
                {say(name)}
              </span>
              <span
                aria-hidden="true"
                className="bg-soft text-brand-ink grid size-9 shrink-0 place-items-center rounded-lg"
              >
                <Icon className="size-5" strokeWidth={1.9} />
              </span>
            </span>
            <b className="text-2xl leading-tight font-bold tabular-nums sm:text-[1.8125rem]">
              {value ?? '—'}
              {of !== undefined && (
                <span className="text-muted text-base font-normal"> {t.of(of)}</span>
              )}
            </b>
            <span className="flex items-end justify-between gap-2">
              {trend ? (
                <Change trend={trend} />
              ) : (
                <span className="text-muted text-[0.9375rem] leading-tight">{say(detail)}</span>
              )}
              <ArrowUpRight
                aria-hidden="true"
                className="text-muted group-hover:text-brand-ink size-4 shrink-0"
              />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Arrange({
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
    <section className="border-box-line bg-box grid gap-3 rounded-2xl border p-5">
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

export interface PendingLine {
  n: number;
  text: (n: number) => string;
  to: string;
  icon: LucideIcon;
  /** Qué abrir al llegar. */
  open?: string;
  /** El número va después, entre paréntesis. */
  after?: boolean;
}

export function Pending({
  lines: all,
  none = t.pending.none,
}: {
  lines: PendingLine[];
  none?: string;
}) {
  const say = useSay();
  const lines = all.filter((line) => line.n > 0);
  if (lines.length === 0)
    return (
      <p className="flex items-center gap-2">
        <CheckIcon aria-hidden="true" className="text-ok size-5" /> {none}
      </p>
    );
  return (
    <ul className="grid gap-1.5">
      {lines.map(({ n, text, to, icon: Icon, open, after }) => (
        <li key={text(2)}>
          <Link
            to={to}
            open={open ?? false}
            className="hover:bg-chip -mx-1 grid grid-cols-[2.375rem_1fr_auto] items-center gap-3 rounded-lg px-1 py-1 leading-tight no-underline"
          >
            <span className="bg-chip grid size-9.5 place-items-center rounded-xl">
              <Icon aria-hidden="true" className="size-5" strokeWidth={1.8} />
            </span>
            <span>
              {after ? (
                <>
                  {say(text(n))} <b>({n})</b>
                </>
              ) : (
                <>
                  <b>{n}</b> {say(text(n))}
                </>
              )}
            </span>
            <ChevronRight aria-hidden="true" className="text-muted size-4" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Courses({
  list,
  data,
  empty,
  max = Infinity,
}: {
  list: CourseSummary[];
  data: PanelData | null;
  empty: string;
  max?: number;
}) {
  const say = useSay();
  if (list.length === 0) return <p className="text-muted">{say(empty)}</p>;
  const cell = 'border-line border-t py-2.5 pr-3 align-middle';
  return (
    <div className="relative -mx-1 overflow-x-auto px-1">
      <table className="w-full text-left">
        <thead>
          <tr className="text-muted text-[0.9375rem]">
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
          {list.slice(0, max).map((c) => {
            const facts = data?.courses.find((x) => x.id === c.id);
            return (
              <tr key={c.id}>
                <th scope="row" className={`${cell} min-w-32 font-bold break-words`}>
                  {c.title}
                  {!c.published && (
                    <span className="text-muted block text-[0.9375rem] font-normal">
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
                      <span className="text-[0.9375rem] tabular-nums">{facts.progress}%</span>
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
      {list.length > max && (
        <Link to="/cursos" className="text-brand-ink mt-2 inline-block font-semibold">
          {say(t.courses.all(list.length))}
        </Link>
      )}
    </div>
  );
}

export function Soon({ list, now }: { list: Entry[]; now: Date }) {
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

export function Help({
  data,
  at,
  onChange,
}: {
  data: PanelData;
  /** Dónde está la ficha de cada alumno. */
  at: '/alumnos' | '/avance';
  onChange: (next: PanelData) => void;
}) {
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
              <Link to={`${at}/${h.id}`} className="text-brand-ink underline">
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

export function News() {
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

export function Shortcuts({ me }: { me: Me }) {
  const template = useContext(TemplateContext);
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(46%,9.375rem),1fr))] gap-2">
      {menuOf(me, template)
        .filter((item) => item.path !== '/')
        .map(({ path, label, icon: Icon }) => (
          <li key={path} className="grid">
            <Link
              to={path}
              className="hover:outline-brand bg-surface grid content-start justify-items-start gap-1.5 rounded-xl px-3 py-3 leading-tight font-semibold no-underline outline-2 -outline-offset-2 outline-transparent"
            >
              <Icon aria-hidden="true" className="text-brand-ink size-6" strokeWidth={1.8} />
              {label}
            </Link>
          </li>
        ))}
    </ul>
  );
}
