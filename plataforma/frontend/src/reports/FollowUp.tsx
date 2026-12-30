import { Empty } from '../ui/Empty';
import { ChevronRight, Mail } from 'lucide-react';
import { PageNote, PageTitle } from '../ui/PageTitle';
import { useState } from 'react';

import { day } from '../dates';
import { api } from '../institution/api';
import { panel } from '../panel/api';
import { useMay } from '../permissions';
import { useSay } from '../template';
import { Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { csv, download } from '../ui/csv';
import { Confirm } from '../ui/Confirm';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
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
        <li key={key} className="max-sm:last:col-span-2">
          <button
            type="button"
            aria-pressed={filter === key}
            onClick={() => onFilter(key)}
            className={`bg-surface hover:border-brand-ink grid h-full w-full content-start gap-1.5 rounded-2xl border p-4 text-left ${
              filter === key ? 'border-brand-ink ring-brand-ink ring-1' : 'border-line'
            }`}
          >
            <span className="text-[1.8125rem] leading-tight font-bold tabular-nums">
              {data.counts[key]}
            </span>{' '}
            <span
              className={`text-[0.9375rem] leading-tight ${filter === key ? 'font-semibold' : 'text-muted'}`}
            >
              {labels[key]}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Le llega un aviso para que siga con ese curso. */
function Remind({
  person,
  course,
}: {
  person: FollowedPerson;
  course: FollowedPerson['courses'][number];
}) {
  const [done, setDone] = useState(course.reminded === true);
  const form = useSubmit(async () => {
    await panel.remind(person.id, course.id);
    setDone(true);
  });
  if (done) return <span className="text-ok font-semibold">{t.reminded}</span>;
  return (
    <>
      <Button
        look="plain"
        disabled={form.busy}
        aria-label={t.remindIn(person.name, course.title)}
        onClick={form.run}
      >
        {t.remind}
      </Button>
      {(form.message ?? Object.values(form.fields)[0]) && (
        <Notice>{form.message ?? Object.values(form.fields)[0]}</Notice>
      )}
    </>
  );
}

/** Una fila por persona y curso, de todas las páginas de la lista que se mira. */
async function sheet(course: string, filter: Filter, own: Record<string, string>): Promise<string> {
  const { signal } = new AbortController();
  const people: FollowedPerson[] = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const next = await reports.followUp(course, filter, page, signal, '', own);
    people.push(...next.people);
    pages = next.pages;
  }
  return csv([
    t.head,
    ...people.flatMap((p) =>
      p.courses.map((c) => [
        p.name,
        p.email ?? p.code ?? '',
        p.last_seen ? day(p.last_seen) : t.never,
        c.title,
        String(c.progress),
        (c.final?.shown ?? '').replace(/^([\d.,]+) de \d+$/, '$1'),
        c.reasons.map((r) => t.why[r]).join(', '),
      ]),
    ),
  ]);
}

function Person({ person: p, single }: { person: FollowedPerson; single: boolean }) {
  return (
    <li className="grid gap-2 px-2 py-4">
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
            {c.reasons.length > 0 && <Remind key={String(c.reminded)} person={p} course={c} />}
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

/** «Avance de los alumnos» del administrador, «Mis alumnos» del docente y el informe de un curso. */
export function FollowUp({ title, courseId }: { title?: string; courseId?: string }) {
  const [course, setCourse] = useState(courseId ?? '');
  const [picked, setFilter] = useState<Filter | null>(null);
  const [page, setPage] = useState(1);
  const [own, setOwn] = useState<Record<string, string>>({});
  // Los de una institución, para mirar solo una sede o una oficina
  const [asks] = useLoad(
    (signal) => (courseId === undefined ? api.ownFields('people', signal) : Promise.resolve(null)),
    'datos',
  );
  const chosen = JSON.stringify(own);
  const key = `${course}|${picked ?? ''}|${String(page)}|${chosen}`;
  const [data, error, setData] = useLoad(async (signal) => {
    const of = picked ?? 'CALL';
    const first = await reports.followUp(course, of, page, signal, '', own);
    // Al abrir, si no hay a quién llamar se ven todos, y no una lista vacía
    return picked === null && first.counts.CALL === 0 && first.counts.ALL > 0
      ? {
          key,
          of: 'ALL' as Filter,
          ...(await reports.followUp(course, 'ALL', page, signal, '', own)),
        }
      : { key, of, ...first };
  }, key);
  const filter = picked ?? data?.of ?? 'CALL';
  const [showCourses, setShowCourses] = useState(true);
  const save = useSubmit(async () => download(t.file, await sheet(course, filter, own)));
  const say = useSay();
  const sends = useMay('announcements.send');
  const [asking, setAsking] = useState(false);
  const [told, setTold] = useState<{ key: string; sent: number } | null>(null);
  const pick = (next: string) => {
    setCourse(next);
    setPage(1);
    setShowCourses(next === '');
  };

  return (
    <section className="grid gap-6">
      {title && (
        <header className="grid gap-2">
          <PageTitle>{title}</PageTitle>
          <PageNote>{t.detail}</PageNote>
        </header>
      )}
      <Loaded value={data} error={error}>
        {(shown) =>
          Object.keys(shown.titles).length === 0 ? (
            <Empty>{t.noCourses}</Empty>
          ) : (
            <>
              {courseId === undefined && (
                <div className="tools empty:hidden">
                  {Object.keys(shown.titles).length > 1 && (
                    <Select
                      label={t.course}
                      options={{ '': t.allCourses, ...shown.titles }}
                      value={course}
                      onChange={(e) => pick(e.target.value)}
                    />
                  )}
                  {(asks?.data ?? [])
                    .filter((f) => f.kind === 'CHOICE')
                    .map((f) => (
                      <Select
                        key={f.id}
                        label={f.name}
                        options={{
                          '': t.any,
                          ...Object.fromEntries(f.choices.map((c) => [c, c])),
                        }}
                        value={own[f.id] ?? ''}
                        onChange={(e) => {
                          setOwn({ ...own, [f.id]: e.target.value });
                          setPage(1);
                        }}
                      />
                    ))}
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
                <div role="status">
                  <Empty>{shown.counts.ALL === 0 ? t.empty : t.emptyFilter}</Empty>
                </div>
              ) : (
                <div className="grid gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p role="status" className="font-semibold">
                      {texts.students(shown.total)}
                    </p>
                    <div className="flex flex-wrap gap-2.5">
                      {sends && filter !== 'ALL' && !Object.values(own).some(Boolean) && (
                        <Button look="plain" onClick={() => setAsking(true)}>
                          {t.remindAll}
                        </Button>
                      )}
                      <Button look="plain" disabled={save.busy} onClick={save.run}>
                        {save.busy ? t.downloading : t.download}
                      </Button>
                    </div>
                  </div>
                  {told?.key === `${course}|${filter}` && (
                    <p role="status" className="text-ok font-semibold">
                      {say(t.remindedAll(told.sent))}
                    </p>
                  )}
                  {asking && (
                    <Confirm
                      title={say(t.remindAllTitle(shown.total))}
                      detail={t.remindAllDetail}
                      action={t.remindAllAction}
                      onConfirm={async () => {
                        const { sent } = await reports.remindAll(course, filter);
                        const { signal } = new AbortController();
                        setData({
                          key,
                          of: filter,
                          ...(await reports.followUp(course, filter, page, signal, '', own)),
                        });
                        setTold({ key: `${course}|${filter}`, sent });
                      }}
                      onClose={() => setAsking(false)}
                    />
                  )}
                  {save.message && <Notice>{save.message}</Notice>}
                  <ul className="sheet divide-line divide-y">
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
              <p className="text-muted text-[0.9375rem]">{t.grace(shown.limits.days)}</p>
              {showCourses && courseId === undefined && shown.courses.length > 1 && (
                <section className="grid gap-3">
                  <h2 className="text-2xl font-bold">{t.byCourse}</h2>
                  <ul className="sheet divide-line divide-y">
                    {shown.courses.map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          onClick={() => {
                            pick(c.id);
                            window.scrollTo(0, 0);
                          }}
                          className="hover:bg-soft flex min-h-16 w-full items-center gap-4 px-2 py-3 text-left"
                        >
                          <span className="min-w-0 flex-1 items-center gap-x-6 lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)]">
                            <span className="block font-semibold break-words">{c.title}</span>
                            <span className="text-muted block text-[0.9375rem]">
                              {texts.students(c.students)} · {t.average(c.progress)}
                            </span>
                            <span
                              className={`block text-[0.9375rem] ${c.call > 0 ? 'text-warn font-semibold' : 'text-muted'}`}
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

/** Una sola persona, desde el buscador o el panel. */
export function OnePerson({ id, back, title }: { id: string; back: string; title: string }) {
  const [data, error] = useLoad((signal) => reports.followUp('', 'ALL', 1, signal, id), id);
  return (
    <section className="grid gap-6">
      <header className="grid justify-items-start gap-2">
        <Link to={back} className="text-brand-ink inline-flex min-h-11 items-center font-semibold">
          {title}
        </Link>
        <PageTitle>{data?.people[0]?.name ?? t.person}</PageTitle>
      </header>
      <Loaded value={data} error={error}>
        {(shown) => (
          <ul className="border-line border-y">
            {shown.people.map((p) => (
              <Person key={p.id} person={p} single={false} />
            ))}
          </ul>
        )}
      </Loaded>
    </section>
  );
}
