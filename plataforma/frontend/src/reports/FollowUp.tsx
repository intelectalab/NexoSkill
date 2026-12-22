import { ChevronRight, Mail } from 'lucide-react';
import { useState } from 'react';

import { Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { type Filter, type FollowedPerson, type FollowUp as Data, reports } from './api';
import { texts } from './texts';

const t = texts.followUp;

const seen = (p: FollowedPerson) =>
  p.last_seen === null ? t.never : p.days === 0 ? t.today : t.away(p.days);

/** Cada cifra es un botón que muestra a esas personas, y no a otras. */
function Counters({
  data,
  filter,
  onFilter,
}: {
  data: Data;
  filter: Filter;
  onFilter: (filter: Filter) => void;
}) {
  const labels = t.filters(data.limits.days, data.limits.progress);
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {(Object.keys(labels) as Filter[]).map((key) => (
        <li key={key} className="last:col-span-2 sm:last:col-span-1">
          <button
            type="button"
            aria-pressed={filter === key}
            onClick={() => onFilter(key)}
            className={`bg-surface grid h-full w-full content-start gap-1 rounded-2xl border-2 p-4 text-left ${
              filter === key ? 'border-brand-ink' : 'border-line hover:border-brand-ink'
            }`}
          >
            <span className="text-3xl leading-none font-bold tabular-nums">{data.counts[key]}</span>{' '}
            <span className={filter === key ? 'font-semibold' : 'text-muted'}>{labels[key]}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Person({ person: p, single }: { person: FollowedPerson; single: boolean }) {
  return (
    <li className="grid gap-2 px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-lg font-semibold break-words">{p.name}</p>
        <p className={p.reasons.includes('AWAY') ? 'text-warn font-semibold' : 'text-muted'}>
          {seen(p)}
        </p>
      </div>
      <ul className="grid gap-1">
        {p.courses.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {!single && (
              <Link to={`/cursos/${c.id}`} className="min-w-0 flex-1 basis-48 break-words">
                {c.title}
              </Link>
            )}
            <span className={c.reasons.includes('BEHIND') ? 'text-warn font-semibold' : ''}>
              {t.progress(c.progress)}
            </span>
            <span
              className={c.reasons.includes('FAILING') ? 'text-warn font-semibold' : 'text-muted'}
            >
              {c.final === null ? t.noFinal : t.final(c.final.shown)}
            </span>
          </li>
        ))}
      </ul>
      {p.email ? (
        <a
          href={`mailto:${p.email}`}
          className="text-brand-ink inline-flex min-h-11 items-center gap-2 justify-self-start font-semibold break-all"
        >
          <Mail aria-hidden="true" className="size-5 shrink-0" />
          {t.write}
          <span className="sr-only">: {p.name}</span>
        </a>
      ) : (
        p.code && <Tag>{p.code}</Tag>
      )}
    </li>
  );
}

/** «Avance y riesgo» del administrador, «Mis alumnos» del docente y el informe de un curso. */
export function FollowUp({ title, courseId }: { title?: string; courseId?: string }) {
  const [course, setCourse] = useState(courseId ?? '');
  const [filter, setFilter] = useState<Filter>('CALL');
  const [page, setPage] = useState(1);
  const key = `${course}|${filter}|${String(page)}`;
  const [data, error] = useLoad(
    async (signal) => ({ key, ...(await reports.followUp(course, filter, page, signal)) }),
    key,
  );
  const [showCourses, setShowCourses] = useState(true);
  const pick = (next: string) => {
    setCourse(next);
    setPage(1);
    setShowCourses(next === '');
  };

  return (
    <section className="grid gap-6">
      {title && (
        <header className="grid gap-2">
          <h1 className="text-4xl font-bold">{title}</h1>
          <p className="text-muted">{t.detail}</p>
        </header>
      )}
      <Loaded value={data} error={error}>
        {(shown) =>
          Object.keys(shown.titles).length === 0 ? (
            <p className="text-muted text-lg">{t.noCourses}</p>
          ) : (
            <>
              {courseId === undefined && Object.keys(shown.titles).length > 1 && (
                <div className="max-w-md">
                  <Select
                    label={t.course}
                    options={{ '': t.allCourses, ...shown.titles }}
                    value={course}
                    onChange={(e) => pick(e.target.value)}
                  />
                </div>
              )}
              <Counters
                data={shown}
                filter={filter}
                onFilter={(next) => {
                  setFilter(next);
                  setPage(1);
                }}
              />
              {shown.key !== key ? (
                // La lista de otra cifra no se muestra debajo de esta
                error === null && <p role="status">Abriendo…</p>
              ) : shown.people.length === 0 ? (
                <p className="text-lg" role="status">
                  {shown.counts.ALL === 0 ? t.empty : t.emptyFilter}
                </p>
              ) : (
                <div className="grid gap-3">
                  <p role="status" className="font-semibold">
                    {texts.students(shown.total)}
                  </p>
                  <ul className="border-line bg-surface divide-line divide-y rounded-2xl border">
                    {shown.people.map((p) => (
                      <Person key={p.id} person={p} single={course !== ''} />
                    ))}
                  </ul>
                  {shown.pages > 1 && (
                    <nav className="flex flex-wrap items-center gap-3" aria-label={t.title}>
                      <Button
                        look="plain"
                        disabled={shown.page === 1}
                        onClick={() => setPage(shown.page - 1)}
                      >
                        {t.previous}
                      </Button>
                      <span className="tabular-nums">{t.page(shown.page, shown.pages)}</span>
                      <Button
                        look="plain"
                        disabled={shown.page >= shown.pages}
                        onClick={() => setPage(shown.page + 1)}
                      >
                        {t.next}
                      </Button>
                    </nav>
                  )}
                </div>
              )}
              <p className="text-muted text-[15px]">{t.grace(shown.limits.days)}</p>
              {showCourses && courseId === undefined && shown.courses.length > 1 && (
                <section className="grid gap-3">
                  <h2 className="text-2xl font-bold">{t.byCourse}</h2>
                  <ul className="border-line bg-surface divide-line divide-y rounded-2xl border">
                    {shown.courses.map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          onClick={() => {
                            pick(c.id);
                            window.scrollTo(0, 0);
                          }}
                          className="hover:bg-soft flex min-h-16 w-full items-center gap-4 px-5 py-3 text-left"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold break-words">{c.title}</span>
                            <span className="text-muted block text-[15px]">
                              {texts.students(c.students)} · {t.average(c.progress)}
                            </span>
                            <span
                              className={`block text-[15px] ${c.call > 0 ? 'text-warn font-semibold' : 'text-muted'}`}
                            >
                              {t.call(c.call)}
                            </span>
                          </span>
                          <ChevronRight aria-hidden="true" className="text-muted size-5 shrink-0" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )
        }
      </Loaded>
    </section>
  );
}
