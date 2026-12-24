import { Target } from 'lucide-react';
import { type ReactNode, useContext, useState } from 'react';

import { timetable } from '../agenda/schedule';
import { ComingUp } from '../agenda/Soon';
import { TodayBlocks } from '../agenda/Timetable';
import { learn } from '../courses/api';
import { PathLine } from '../courses/MyPaths';
import { myPaths, stepNow } from '../courses/pathsApi';
import { today as todayName } from '../dates';
import { LatestAnnouncements } from '../notices/Announcements';
import { practice } from '../practice/api';
import { ShopBlock } from '../sales/ShopBlock';
import { type Block, TemplateContext, uses } from '../template';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { texts } from './texts';
import { Shelf, Today, todays } from './Today';

const t = texts.studentHome;
type Part = Block | 'shelf';
const HALF: Part[] = ['shelf', 'soon', 'news'];

/**
 * El orden lo pone la institución. El horario va en la misma hoja que lo que sigue, y los cursos acompañan a la
 * primera parte angosta que venga después.
 */
export function partsOf(home: Block[]): Part[] {
  if (!home.includes('next')) return home;
  const first = home.find((b) => b === 'next' || b === 'today');
  const parts: Part[] = home
    .filter((b) => (b !== 'next' && b !== 'today') || b === first)
    .map((b) => (b === 'today' ? 'next' : b));
  const after = parts.findIndex((b, i) => i > parts.indexOf('next') && HALF.includes(b));
  parts.splice(after === -1 ? parts.length : after, 0, 'shelf');
  return parts;
}

/** El día del alumno: lo que sigue, sus cursos y lo que tiene fecha. */
export function StudentHome({ name, notebooks }: { name: string; notebooks: boolean }) {
  const template = useContext(TemplateContext);
  const { home } = template;
  const [now] = useState(() => new Date());
  const practices = uses(template, 'practice');
  const sells = uses(template, 'sales');
  const scheduled = uses(template, 'timetable') && home.includes('today');
  const [courses, error] = useLoad((signal) => learn.list(signal), 'courses');
  const [map] = useLoad((signal) => practice.map(signal), 'map');
  const [routes] = useLoad(myPaths.all, 'paths');
  const mine = routes?.find((p) => p.following);
  const inPath = (mine && stepNow(mine)?.id) ?? null;
  const [week] = useLoad(
    (signal) => (scheduled ? timetable.week(null, signal) : Promise.resolve([])),
    'week',
  );
  const blocks: Record<Part, ReactNode> = {
    next: (
      <Loaded value={courses} error={error}>
        {(list) => (
          <div className="grid gap-4">
            <Today
              courses={list}
              blocks={todays(week ?? [], now)}
              now={now}
              sells={sells}
              inPath={inPath}
            />
            <PathLine list={routes} starting={list.length === 0} />
          </div>
        )}
      </Loaded>
    ),
    shelf: courses !== null && courses.length > 0 && (
      <Shelf courses={courses} notebooks={notebooks} />
    ),
    practice: practices && map !== null && map.errors > 0 && (
      <Link
        to="/practicar/errores"
        className="border-line hover:bg-soft flex min-h-14 items-center gap-3 border-y px-2 font-semibold no-underline"
      >
        <Target aria-hidden="true" className="text-brand-ink size-6 shrink-0" />
        {t.errors(map.errors)}
      </Link>
    ),
    today: <TodayBlocks />,
    soon: <ComingUp />,
    news: <LatestAnnouncements />,
    shop: sells && <ShopBlock />,
  };
  // Sin cursos no hay repisa, y su pareja ocupa el ancho
  const parts = partsOf(home).filter((p) => p !== 'shelf' || courses?.length !== 0);
  const wide = parts.map((part, i) => {
    if (!HALF.includes(part)) return true;
    let from = i;
    while (from > 0 && HALF.includes(parts[from - 1] as Part)) from -= 1;
    const second = (i - from) % 2 === 1;
    return !second && !HALF.includes(parts[i + 1] as Part);
  });
  return (
    <div className="grid gap-9">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h1 className="text-4xl font-bold break-words first-letter:uppercase">{todayName(now)}</h1>
        <p className="text-muted text-lg">
          {practices && map !== null && map.streak > 1
            ? t.streak(name, map.streak)
            : texts.home.hello(name)}
        </p>
      </header>
      <div className="grid gap-x-11 gap-y-9 lg:grid-cols-[7fr_5fr]">
        {parts.map((part, i) => (
          <div key={part} className={`min-w-0 empty:hidden ${wide[i] ? 'lg:col-span-2' : ''}`}>
            {blocks[part]}
          </div>
        ))}
      </div>
    </div>
  );
}
