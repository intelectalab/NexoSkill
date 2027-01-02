import { Empty } from '../ui/Empty';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { MenuTitle, PageTitle } from '../ui/PageTitle';
import type { ReactNode } from 'react';

import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { Ring } from '../ui/Pen';
import { useLoad } from '../ui/useLoad';
import { mine, type MyGrades } from './api';
import { texts } from './texts';
import { useSay } from '../template';

const t = texts.mine;

export function MyGradesList() {
  const [list, error] = useLoad((signal) => mine.list(signal), 'mine');
  return (
    <section className="grid gap-6">
      <MenuTitle>{t.title}</MenuTitle>
      {error && <Notice>{error}</Notice>}
      {list === null && !error && <p role="status">{texts.loading}</p>}
      {list?.length === 0 && <Empty>{t.empty}</Empty>}
      {list !== null && list.length > 0 && (
        <ul className="sheet divide-line divide-y">
          {list.map((c) => (
            <li key={c.id}>
              <Link
                to={`/notas/${c.id}`}
                className="hover:bg-soft flex min-h-16 items-center gap-5 px-2 py-3 no-underline"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-xl font-bold break-words">{c.title}</span>
                  <span className="text-muted block">
                    {c.total === 0 ? t.none : t.graded(c.graded, c.total)}
                  </span>
                </span>
                {c.final && (
                  <span className="shrink-0 text-xl font-bold tabular-nums">
                    {c.final.passes ? c.final.shown : <Ring>{c.final.shown}</Ring>}
                  </span>
                )}
                <ChevronRight aria-hidden="true" className="text-muted size-5 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function CourseGrades({ id }: { id: string }) {
  const [shown, error] = useLoad((signal) => mine.course(id, signal), id);
  return (
    <section className="grid gap-6">
      <Link
        to="/notas"
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {t.title}
      </Link>
      {error && <Notice>{error}</Notice>}
      {shown === null ? (
        !error && <p role="status">{texts.loading}</p>
      ) : (
        <>
          <PageTitle>{shown.title}</PageTitle>
          <CourseMarks shown={shown} />
        </>
      )}
    </section>
  );
}

/** Su promedio y cada evaluación. La familia lo ve igual que el alumno, sin entrar a la actividad. */
export function CourseMarks({ shown, theirs = false }: { shown: MyGrades; theirs?: boolean }) {
  const say = useSay();
  const v = theirs ? { ...t, ...texts.theirs } : t;
  const { needed } = shown;
  return (
    <>
      {shown.items.length === 0 ? (
        <Empty>{v.none}</Empty>
      ) : (
        <>
          <section className="grid gap-2">
            <h2 className="font-semibold">{shown.zero ? v.averageZero : v.average}</h2>
            <p className="font-display py-1 text-5xl leading-none font-bold tabular-nums">
              {shown.final && !shown.final.passes ? (
                <span className="mx-[0.6em] my-[0.35em] inline-block">
                  <Ring>{shown.final.shown}</Ring>
                </span>
              ) : (
                (shown.final?.shown ?? v.noFinal)
              )}
            </p>
            {shown.final && (
              <p className="font-semibold">{shown.final.passes ? v.passing : v.failing}</p>
            )}
            <p className="text-muted">{v.pass(shown.pass)}</p>
            {needed.state === 'NEEDS' && needed.grade && <p>{v.needs(needed.grade)}</p>}
            {needed.state === 'SURE' && <p>{v.sure}</p>}
            {needed.state === 'IMPOSSIBLE' && <p>{say(v.impossible)}</p>}
          </section>
          <ul className="sheet divide-line divide-y">
            {shown.items.map((item) => (
              <li key={item.id}>
                <Row
                  // La asistencia no se abre: su detalle, día por día, está en la portada del curso
                  to={
                    theirs
                      ? null
                      : item.type === 'ATTENDANCE'
                        ? `/cursos/${shown.id}`
                        : `/cursos/${shown.id}/${item.id}`
                  }
                  className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2 py-3 no-underline"
                >
                  <span className="min-w-0 flex-1 basis-52">
                    <span className="block font-semibold break-words">{item.title}</span>
                    <span className="text-muted block text-[0.9375rem]">
                      {texts.kinds[item.type]}
                      {item.group && ` · ${item.group}`} ·{' '}
                      {item.substitute
                        ? v.substitute
                        : item.share > 0
                          ? v.share(item.share)
                          : v.noShare}
                    </span>
                    {item.note && <span className="block font-semibold">{v[item.note]}</span>}
                  </span>
                  <span
                    className={
                      item.grade === null
                        ? 'text-muted'
                        : `text-xl font-bold tabular-nums ${item.note ? 'text-muted line-through' : ''}`
                    }
                  >
                    {item.grade ??
                      (item.type === 'ATTENDANCE' ? t.noClasses : t.states[item.state])}
                  </span>
                </Row>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function Row({
  to,
  className,
  children,
}: {
  to: string | null;
  className: string;
  children: ReactNode;
}) {
  return to === null ? (
    <div className={className}>{children}</div>
  ) : (
    <Link to={to} className={`hover:bg-soft ${className}`}>
      {children}
    </Link>
  );
}
