import { ArrowLeft, ChevronRight } from 'lucide-react';

import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { mine } from './api';
import { texts } from './texts';

const t = texts.mine;

export function MyGradesList() {
  const [list, error] = useLoad((signal) => mine.list(signal), 'mine');
  return (
    <section className="grid gap-6">
      <h1 className="text-4xl font-bold">{t.title}</h1>
      {error && <Notice>{error}</Notice>}
      {list === null && !error && <p role="status">{texts.loading}</p>}
      {list?.length === 0 && <p className="text-muted text-lg">{t.empty}</p>}
      {list !== null && list.length > 0 && (
        <ul className="border-line bg-surface divide-line divide-y rounded-2xl border">
          {list.map((c) => (
            <li key={c.id}>
              <Link
                to={`/notas/${c.id}`}
                className="hover:bg-soft flex min-h-20 items-center gap-4 px-5 py-4 no-underline"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-xl font-bold break-words">{c.title}</span>
                  <span className="text-muted block">
                    {c.total === 0 ? t.none : t.graded(c.graded, c.total)}
                  </span>
                </span>
                {c.final && (
                  <span className="shrink-0 text-xl font-bold tabular-nums">{c.final.shown}</span>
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
  const { needed } = shown ?? {};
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
          <h1 className="text-4xl font-bold break-words">{shown.title}</h1>
          {shown.items.length === 0 ? (
            <p className="text-muted text-lg">{t.none}</p>
          ) : (
            <>
              <section className="border-line bg-surface grid gap-2 rounded-2xl border p-5 sm:p-8">
                <h2 className="font-semibold">{shown.zero ? t.averageZero : t.average}</h2>
                <p className="text-4xl font-bold tabular-nums">{shown.final?.shown ?? t.noFinal}</p>
                {shown.final && (
                  <p className={`font-semibold ${shown.final.passes ? 'text-ok' : 'text-bad'}`}>
                    {shown.final.passes ? t.passing : t.failing}
                  </p>
                )}
                <p className="text-muted">{t.pass(shown.pass)}</p>
                {needed?.state === 'NEEDS' && needed.grade && <p>{t.needs(needed.grade)}</p>}
                {needed?.state === 'SURE' && <p>{t.sure}</p>}
                {needed?.state === 'IMPOSSIBLE' && <p>{t.impossible}</p>}
              </section>
              <ul className="border-line bg-surface divide-line divide-y rounded-2xl border">
                {shown.items.map((item) => (
                  <li key={item.id}>
                    <Link
                      to={`/cursos/${id}/${item.id}`}
                      className="hover:bg-soft flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-4 no-underline"
                    >
                      <span className="min-w-0 flex-1 basis-52">
                        <span className="block font-semibold break-words">{item.title}</span>
                        <span className="text-muted block text-[15px]">
                          {texts.kinds[item.type]}
                          {item.group && ` · ${item.group}`} ·{' '}
                          {item.substitute
                            ? t.substitute
                            : item.share > 0
                              ? t.share(item.share)
                              : t.noShare}
                        </span>
                        {item.note && <span className="block font-semibold">{t[item.note]}</span>}
                      </span>
                      <span
                        className={
                          item.grade === null
                            ? 'text-muted'
                            : `text-xl font-bold tabular-nums ${item.note ? 'text-muted line-through' : ''}`
                        }
                      >
                        {item.grade ?? t.states[item.state]}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
