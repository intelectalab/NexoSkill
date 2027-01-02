import { type ReactNode, useContext, useState } from 'react';

import { timetable } from '../agenda/schedule';
import { MarkMine } from '../agenda/MarkMine';
import { ComingUp } from '../agenda/Soon';
import { learn } from '../courses/api';
import { PathLine } from '../courses/MyPaths';
import { myPaths, stepNow } from '../courses/pathsApi';
import { today as todayName } from '../dates';
import { LiveNow } from '../live/LiveNow';
import { LatestAnnouncements } from '../notices/Announcements';
import { texts as panelTexts } from '../panel/texts';
import { type LearningMap, practice, type Topic } from '../practice/api';
import { texts as practiceTexts } from '../practice/texts';
import { looks, useStart } from '../practice/topics';
import { ShopBlock } from '../sales/ShopBlock';
import { MyTraining } from '../training/MyTraining';
import { type Block, TemplateContext, uses } from '../template';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import type { Me } from './api';
import { Hero, heroMain, heroPlain } from './Hero';
import { screensOf } from './menus';
import { texts } from './texts';
import { Welcome } from './HomeWelcome';
import { Head, Hours, Next, Shelf, todays, toFollow } from './Today';

const t = texts.studentHome;
type Part = Block | 'shelf';
const HALF: Part[] = ['shelf', 'today', 'soon', 'news'];
const FEW = 5;

/** El orden lo pone la institución. Los cursos acompañan a la primera parte angosta que venga después de lo que sigue. */
export function partsOf(home: Block[]): Part[] {
  if (!home.includes('next')) return home;
  const parts: Part[] = [...home];
  const after = parts.findIndex((b, i) => i > parts.indexOf('next') && HALF.includes(b));
  parts.splice(after === -1 ? parts.length : after + 1, 0, 'shelf');
  return parts;
}

/** El inicio del alumno: lo que sigue, su día, sus cursos y lo que tiene fecha. */
export function StudentHome({ me }: { me: Me }) {
  const template = useContext(TemplateContext);
  const { home, level = 'SCHOOL' } = template;
  const [now] = useState(() => new Date());
  const practices = uses(template, 'practice');
  const sells = uses(template, 'sales');
  const scheduled = uses(template, 'timetable') && home.includes('today');
  const [courses, error] = useLoad((signal) => learn.list(signal), 'courses');
  const [map, mapError] = useLoad((signal) => practice.map(null, signal), 'map');
  const [routes] = useLoad(myPaths.all, 'paths');
  const mine = routes?.find((p) => p.following);
  const inPath = (mine && stepNow(mine)?.id) ?? null;
  const [week] = useLoad(
    (signal) => (scheduled ? timetable.week(null, signal) : Promise.resolve([])),
    'week',
  );
  const blocks = todays(week ?? [], now);
  const hello = `${panelTexts.greeting(now.getHours())}, ${me.first_name}`;
  /** Donde cada quien arma su ruta, el inicio son sus temas. Si todavía no tiene, sigue con su curso. */
  const topics = (level === 'ACADEMY' || level === 'CENTER') && uses(template, 'path');
  const waiting = topics && map === null && mapError === null;
  const path = topics && map !== null && map.topics.some((topic) => topic.mine);

  const trains = uses(template, 'training');
  const pieces: Record<Part, ReactNode> = {
    next: (
      <div className="grid gap-4">
        {path && <MyTopics map={map} />}
        <Loaded value={waiting ? null : courses} error={error}>
          {(list) =>
            path ? null : (
              <Next course={toFollow(list, blocks, now, inPath)} courses={list} sells={sells} />
            )
          }
        </Loaded>
        <PathLine list={routes} starting={path || courses?.length === 0} />
      </div>
    ),
    shelf: courses !== null && courses.length > 0 && <Shelf courses={courses} />,
    practice: practices && !path && map !== null && <Daily map={map} young={isYoung(level)} />,
    today: blocks.length > 0 && <Hours blocks={blocks} now={now} />,
    soon: <ComingUp />,
    news: <LatestAnnouncements />,
    shop: sells && <ShopBlock />,
    training: trains && <MyTraining />,
  };
  // Lo que no tiene nada que mostrar no ocupa sitio, y su pareja toma el ancho
  const parts = partsOf(home).filter((p) => pieces[p] !== false);
  const wide = parts.map((part, i) => {
    if (!HALF.includes(part)) return true;
    let from = i;
    while (from > 0 && HALF.includes(parts[from - 1] as Part)) from -= 1;
    const second = (i - from) % 2 === 1;
    return !second && !HALF.includes(parts[i + 1] as Part);
  });
  const more = screensOf(me, template).filter((item) => item.aside);
  return (
    <div className="grid gap-7">
      <header>
        {topics && <p className="text-muted">{hello}</p>}
        <h1 className="text-4xl leading-tight font-bold break-words">
          {topics ? practiceTexts.path.title : hello}
        </h1>
        <p className="text-muted first-letter:uppercase">
          {todayName(now)}
          {practices && map !== null && map.streak.weeks > 0 && ` · ${t.streak(map.streak.weeks)}`}
        </p>
      </header>
      <Welcome />
      <MarkMine />
      <LiveNow />
      <div className="grid gap-x-8 gap-y-7 lg:grid-cols-2">
        {parts.map((part, i) => (
          <div key={part} className={`min-w-0 empty:hidden ${wide[i] ? 'lg:col-span-2' : ''}`}>
            {pieces[part]}
          </div>
        ))}
      </div>
      {more.length > 0 && (
        <nav aria-label={t.more} className="grid gap-3">
          <h2 className="text-2xl font-bold">{t.more}</h2>
          <ul className="flex flex-wrap gap-2.5">
            {more.map(({ path: to, label, icon: Icon }) => (
              <li key={to}>
                <Link
                  to={to}
                  className="border-line bg-surface hover:bg-soft rounded-button inline-flex min-h-11 items-center gap-2 border px-4 font-semibold no-underline"
                >
                  <Icon aria-hidden="true" className="text-brand-ink size-5" strokeWidth={1.8} />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}

const isYoung = (level: string) => ['KINDER', 'PRIMARY', 'SCHOOL'].includes(level);

/** Un tema para hoy, con su nivel. En las escolares es un reto; en las demás, un repaso. */
function Daily({ map, young }: { map: LearningMap; young: boolean }) {
  const { start, busy, message } = useStart();
  const topic = map.topics.find((one) => one.id === map.current);
  if (!topic && map.errors === 0) return null;
  const plain = `rounded-button inline-flex min-h-11 items-center border px-5 font-semibold no-underline ${young ? 'border-on-accent/50 hover:bg-on-accent/10' : 'border-line bg-surface hover:bg-soft'}`;
  return (
    <section
      aria-label={young ? t.practice.young : t.practice.adult}
      className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-2xl px-6 py-4 ${
        young ? 'bg-accent text-on-accent' : 'bg-soft border-line border-l-brand border border-l-4'
      }`}
    >
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="text-2xl leading-tight font-bold break-words">
          {young ? t.practice.young : t.practice.adult}
          {topic && `: ${topic.title}`}
        </h2>
        {topic && <p>{t.level(topic.next, topic.unit)}</p>}
        {message && <Notice>{message}</Notice>}
      </div>
      <div className="flex flex-wrap gap-2.5">
        {topic && (
          <button
            type="button"
            disabled={busy}
            onClick={() => start(topic.id, topic.next)}
            className={`rounded-button min-h-11 px-6 font-bold hover:brightness-110 disabled:opacity-50 ${young ? 'bg-hero text-hero-ink' : 'bg-brand text-on-brand'}`}
          >
            {t.start}
          </button>
        )}
        {map.errors > 0 && (
          <Link to="/mi-ruta/errores" className={plain}>
            {t.errors(map.errors)}
          </Link>
        )}
        <Link to="/mi-ruta/temas" className={plain}>
          {t.other}
        </Link>
      </div>
    </section>
  );
}

/** La ruta de quien estudia por su cuenta: el tema que sigue, cómo va y los demás. */
function MyTopics({ map }: { map: LearningMap }) {
  const { start, busy, message } = useStart();
  const mine = map.topics.filter((topic) => topic.mine);
  const current = mine.find((topic) => topic.id === map.current);
  const count = (state: Topic['state']) => mine.filter((topic) => topic.state === state).length;
  const at = Math.max(0, current ? mine.indexOf(current) - 1 : 0);
  const p = t.path;
  const figures: [number, string][] = [
    [mine.length, p.topics(mine.length)],
    [count('STARTED'), p.going],
    [count('REVIEW'), p.review],
    [count('MASTERED'), p.mastered(count('MASTERED'))],
  ];
  return (
    <>
      <Hero
        label={p.here}
        aside={
          <dl className="grid grid-cols-2 gap-2.5">
            {figures.map(([n, name]) => (
              <div
                key={name}
                className="bg-hero-ink/10 flex min-w-32 flex-col-reverse rounded-xl px-4 py-2.5"
              >
                <dt className="text-[0.9375rem] leading-tight">{name}</dt>
                <dd className="text-2xl leading-tight font-bold tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
        }
      >
        <p>{p.here}</p>
        <h2 className="text-3xl leading-tight font-bold text-balance break-words">
          {current ? p.topic(current.title, current.next) : practiceTexts.path.done}
        </h2>
        {current && <p className="break-words">{current.unit}</p>}
        <div className="mt-3 flex flex-wrap gap-3">
          {current && (
            <button
              type="button"
              disabled={busy}
              onClick={() => start(current.id, current.next)}
              className={heroMain}
            >
              {p.go}
            </button>
          )}
          {map.errors > 0 && (
            <Link to="/mi-ruta/errores" className={heroPlain}>
              {t.errors(map.errors)}
            </Link>
          )}
        </div>
      </Hero>
      {message && <Notice>{message}</Notice>}
      <section className="grid gap-3">
        <Head
          title={p.mine}
          to={mine.length > FEW ? '/mi-ruta' : '/mi-ruta/temas'}
          more={mine.length > FEW ? p.all(mine.length) : p.add}
        />
        <ol className="grid gap-2.5">
          {mine.slice(at, at + FEW).map((topic) => {
            const { icon: Icon, ink } = looks[topic.state];
            return (
              <li
                key={topic.id}
                className={`bg-surface flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border px-4 py-3 ${topic.id === map.current ? 'border-accent border-2' : 'border-line'}`}
              >
                <span className="bg-soft grid size-8 shrink-0 place-items-center rounded-full font-bold tabular-nums">
                  {mine.indexOf(topic) + 1}
                </span>
                <span className="min-w-0 flex-1 basis-40 leading-tight">
                  <b className="block break-words">{topic.title}</b>
                  <span className="text-muted break-words">
                    {p.levels(topic.mastered, topic.total)}
                  </span>
                </span>
                <span className={`flex items-center gap-1.5 font-semibold ${ink}`}>
                  <Icon aria-hidden="true" className="size-4.5" />
                  {practiceTexts.states[topic.state]}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => start(topic.id, topic.next)}
                  className="border-line hover:bg-soft rounded-button min-h-11 border px-4 font-semibold disabled:opacity-50"
                >
                  {p.practice(topic.next)}
                  <span className="sr-only">: {topic.title}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
