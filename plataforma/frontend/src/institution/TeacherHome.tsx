import { ChevronRight } from 'lucide-react';
import { useState } from 'react';

import { timetable } from '../agenda/schedule';
import { ComingUp } from '../agenda/Soon';
import { TodayBlocks } from '../agenda/Timetable';
import { today as todayName } from '../dates';
import { grading, type Pending } from '../grades/api';
import { nameOf, pathOf } from '../grades/pending';
import { Classrooms } from '../kids/Classrooms';
import { LatestAnnouncements } from '../notices/Announcements';
import { useMay } from '../permissions';
import { reports } from '../reports/api';
import { useFeature, useSay } from '../template';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { texts } from './texts';
import { Hours, todays } from './Today';

const t = texts.teacherHome;
const FIRST = 4;

/** El día del docente: su horario junto a lo que espera nota, y a quién llamar. */
export function TeacherHome({ name }: { name: string }) {
  const word = useSay();
  const [now] = useState(() => new Date());
  const grades = useMay('grades.change');
  const seesReports = useMay('reports.view');
  const scheduled = useFeature('timetable') && grades;
  const [queue, queueError] = useLoad(
    (signal) => (grades ? grading.queue(signal) : Promise.resolve([])),
    'queue',
  );
  const [week] = useLoad(
    (signal) => (scheduled ? timetable.week(null, signal) : Promise.resolve([])),
    'week',
  );
  const [follow, followError] = useLoad(
    (signal) => (seesReports ? reports.followUp('', 'CALL', 1, signal) : Promise.resolve(null)),
    'call',
  );
  const blocks = todays(week ?? [], now);
  return (
    <div className="grid gap-9">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h1 className="text-4xl font-bold break-words first-letter:uppercase">{todayName(now)}</h1>
        <p className="text-muted text-lg">{texts.home.hello(name)}</p>
      </header>
      {grades ? (
        <section
          aria-label={t.queue}
          className={`bg-surface border-line grid overflow-hidden rounded-2xl border ${blocks.length > 0 ? 'md:grid-cols-[11rem_1fr]' : ''}`}
        >
          {blocks.length > 0 && <Hours blocks={blocks} courses={[]} now={now} />}
          <div className="p-6 sm:p-8">
            <Loaded value={queue} error={queueError}>
              {(list) => <Waiting list={list} />}
            </Loaded>
          </div>
        </section>
      ) : (
        <TodayBlocks />
      )}
      {seesReports && (
        <Link
          to="/alumnos"
          className="border-line hover:bg-soft flex min-h-16 items-center gap-4 border-y px-2 py-2 no-underline"
        >
          <span className="flex flex-1 flex-wrap items-baseline gap-x-4">
            <span className="text-lg font-bold">{t.call}</span>
            <span className={follow?.total ? 'text-warn font-semibold' : 'text-muted'}>
              {word(follow ? t.callCount(follow.total) : (followError ?? texts.loading))}
            </span>
          </span>
          <ChevronRight aria-hidden="true" className="text-muted size-5 shrink-0" />
        </Link>
      )}
      {useMay('attendance.take') && <Classrooms />}
      <div className="grid gap-10 lg:grid-cols-2">
        <ComingUp />
        <LatestAnnouncements />
      </div>
    </div>
  );
}

function Waiting({ list }: { list: Pending[] }) {
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h2 className="text-3xl leading-tight font-bold">{t.queueCount(list.length)}</h2>
        <Link
          to="/por-calificar"
          className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
        >
          {t.queue}
        </Link>
      </div>
      {list.length > 0 && (
        <ul className="divide-line border-line divide-y border-y">
          {list.slice(0, FIRST).map((p) => (
            <li key={p.id}>
              <Link
                to={pathOf(p)}
                className="group grid min-h-14 content-center gap-x-6 py-2 no-underline sm:grid-cols-[1fr_1fr] sm:items-baseline"
              >
                <span className="font-semibold break-words group-hover:underline">
                  {nameOf(p.student)}
                </span>
                <span className="text-muted break-words">{p.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
