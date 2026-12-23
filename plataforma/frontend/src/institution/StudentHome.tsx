import { ArrowRight, Flame, Target } from 'lucide-react';

import { ComingUp } from '../agenda/Soon';
import { TodayBlocks } from '../agenda/Timetable';
import { learn } from '../courses/api';
import { Cover } from '../courses/Cover';
import { LatestAnnouncements } from '../notices/Announcements';
import { practice } from '../practice/api';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { texts } from './texts';

const t = texts.studentHome;

/** Lo primero: con qué sigue en cada curso. Después, lo que tiene fecha. */
export function StudentHome({ name, about }: { name: string; about: string }) {
  const [courses, error] = useLoad((signal) => learn.list(signal), 'courses');
  const [map] = useLoad((signal) => practice.map(signal), 'map');
  // Solo se resalta uno: con el que conviene empezar
  const first = courses?.find((c) => c.next)?.id;
  return (
    <div className="grid gap-10">
      <header className="grid gap-2">
        <h1 className="text-4xl font-bold break-words">{texts.home.hello(name)}</h1>
        <p className="text-muted text-lg">{about}</p>
        {map !== null && map.streak > 1 && (
          <p className="text-warn flex items-center gap-2 font-semibold">
            <Flame aria-hidden="true" className="size-5" /> {t.streak(map.streak)}
          </p>
        )}
      </header>
      <section className="grid gap-3">
        <h2 className="text-2xl font-bold">{t.next}</h2>
        <Loaded value={courses} error={error}>
          {(list) =>
            list.length === 0 ? (
              <p className="text-muted text-lg">{t.noCourses}</p>
            ) : (
              <ul className="higher:gap-2 higher:sm:grid-cols-1 grid gap-4 sm:grid-cols-2">
                {list.map((c) => (
                  <li key={c.id}>
                    <Link
                      to={c.next ? `/cursos/${c.id}/${c.next.id}` : `/cursos/${c.id}`}
                      className="border-line bg-surface hover:border-brand-ink grid h-full content-start gap-2 rounded-2xl border-2 p-5 no-underline"
                    >
                      <Cover id={c.id} title={c.title} cover={c.cover} />
                      <span className="flex items-start gap-2 text-lg font-bold break-words">
                        <span className="min-w-0 flex-1">
                          <span className={c.id === first ? 'marked' : ''}>
                            {c.next ? c.next.title : c.progress === 100 ? t.finished : t.waiting}
                          </span>
                        </span>
                        <ArrowRight
                          aria-hidden="true"
                          className="text-brand-ink mt-1 size-5 shrink-0"
                        />
                      </span>
                      <span className="text-muted text-[15px]">{t.progress(c.progress)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
        {map !== null && map.errors > 0 && (
          <Link
            to="/practicar/errores"
            className="border-line bg-surface hover:border-brand-ink flex min-h-16 items-center gap-3 rounded-2xl border-2 px-5 py-3 font-semibold no-underline"
          >
            <Target aria-hidden="true" className="text-brand-ink size-6 shrink-0" />
            {t.errors(map.errors)}
          </Link>
        )}
      </section>
      <TodayBlocks />
      <div className="grid gap-10 lg:grid-cols-2">
        <ComingUp />
        <LatestAnnouncements />
      </div>
    </div>
  );
}
