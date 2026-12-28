import { Empty } from '../ui/Empty';
import { ArrowLeft, Check, Signpost } from 'lucide-react';
import { PageTitle } from '../ui/PageTitle';
import { useState } from 'react';

import { type Catalog, shop } from '../sales/api';
import { useFeature, useSay } from '../template';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { plain } from '../ui/plain';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { finished, type MyPath, myPaths, type PathStep, stepNow } from './pathsApi';
import { texts } from './pathTexts';

const t = texts.mine;
const link = 'text-brand-ink inline-flex min-h-11 items-center font-semibold';

/** Las rutas que propone la institución. La que sigue va primero. */
export function MyPaths() {
  const say = useSay();
  const sells = useFeature('sales');
  const [first, error] = useLoad(myPaths.all, 'paths');
  const [catalog] = useLoad(
    (signal) => (sells ? shop.catalog(signal) : Promise.resolve(null)),
    'catalog',
  );
  const [saved, setSaved] = useState<MyPath[] | null>(null);
  const list = saved ?? first;
  const has = list?.some((p) => p.following) ?? false;
  return (
    <section className="grid gap-8">
      <Link to="/cursos" className={`${link} gap-2 justify-self-start`}>
        <ArrowLeft aria-hidden="true" className="size-5" /> {say(t.back)}
      </Link>
      <header className="grid gap-2">
        <PageTitle>{texts.title}</PageTitle>
        <p className="text-muted max-w-prose text-lg">{say(t.about)}</p>
      </header>
      <Loaded value={list} error={error}>
        {(all) =>
          all.length === 0 ? (
            <Empty>{t.empty}</Empty>
          ) : (
            <div className="grid gap-10">
              {[...all]
                .sort((a, b) => Number(b.following) - Number(a.following))
                .map((path) => (
                  <One
                    key={path.id}
                    path={path}
                    other={has && !path.following}
                    catalog={catalog}
                    onChange={setSaved}
                  />
                ))}
            </div>
          )
        }
      </Loaded>
    </section>
  );
}

function One({
  path,
  other,
  catalog,
  onChange,
}: {
  path: MyPath;
  /** Ya sigue otra. */
  other: boolean;
  catalog: Catalog | null;
  onChange: (next: MyPath[]) => void;
}) {
  const say = useSay();
  const now = stepNow(path);
  const form = useSubmit(async () =>
    onChange(await (path.following ? myPaths.leave() : myPaths.follow(path.id))),
  );
  const action = path.following ? t.leave : other ? t.change : t.follow;
  return (
    <section aria-label={path.name} className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid min-w-0 flex-1 basis-64 gap-1">
          {path.following && <p className="text-brand-ink font-bold">{t.yours}</p>}
          <h2 className="text-3xl leading-tight font-bold break-words">{path.name}</h2>
          {path.audience && <p className="text-muted break-words">{path.audience}</p>}
          <p className="tabular-nums">
            {now === null
              ? say(t.finished)
              : say(
                  finished(path) > 0 || path.following
                    ? t.count(finished(path), path.courses.length)
                    : t.size(path.courses.length),
                )}
          </p>
        </div>
        <Button
          look={path.following ? 'plain' : 'main'}
          disabled={form.busy}
          aria-label={texts.of(action, path.name)}
          onClick={form.run}
        >
          {action}
        </Button>
      </div>
      {form.message && <Notice>{form.message}</Notice>}
      <ol className="sheet divide-line divide-y">
        {path.courses.map((course, i) => (
          <Step
            key={course.id}
            course={course}
            number={i + 1}
            now={path.following && course.id === now?.id}
            sold={isSold(course, catalog)}
          />
        ))}
      </ol>
    </section>
  );
}

/** Suelto, en un paquete o en un plan. De estos dos el catálogo dice los nombres. */
function isSold(course: PathStep, catalog: Catalog | null): boolean {
  return (
    catalog !== null &&
    (catalog.data.some((c) => c.id === course.id) ||
      [...catalog.bundles, ...catalog.plans].some((c) => c.courses.includes(course.title)))
  );
}

function Step({
  course,
  number,
  now,
  sold,
}: {
  course: PathStep;
  number: number;
  now: boolean;
  sold: boolean;
}) {
  const say = useSay();
  const done = course.state === 'DONE';
  return (
    <li
      aria-current={now ? 'step' : undefined}
      className={`flex items-start gap-4 px-2 py-4 ${now ? 'bg-soft' : ''}`}
    >
      <span
        className={`font-display grid size-9 shrink-0 place-items-center text-2xl font-bold tabular-nums ${done ? 'text-ok' : now ? 'text-brand-ink' : 'text-muted'}`}
      >
        {done ? <Check aria-hidden="true" className="size-6" /> : number}
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-6 gap-y-1">
        <div className="grid min-w-0 flex-1 basis-56 gap-1">
          {now && <p className="font-semibold">{t.now}</p>}
          <h3 className="text-xl leading-tight font-bold break-words">{course.title}</h3>
          {course.summary && <p className="text-muted line-clamp-2">{plain(course.summary)}</p>}
          <p className={done ? 'text-ok font-semibold' : 'text-muted tabular-nums'}>
            {t.state[course.state](course.progress)}
          </p>
          {now && course.state === 'OUT' && !sold && <p>{t.ask}</p>}
        </div>
        {course.state === 'IN' || course.state === 'TRIAL' ? (
          <Link
            to={`/cursos/${course.id}`}
            aria-label={texts.of(t.open, course.title)}
            className={link}
          >
            {t.open}
          </Link>
        ) : (
          course.state === 'OUT' &&
          sold && (
            <Link to="/catalogo" aria-label={say(texts.of(t.buy, course.title))} className={link}>
              {t.buy}
            </Link>
          )
        )}
      </div>
    </li>
  );
}

/** En el inicio: qué le toca en su ruta o, si todavía no lleva ningún curso, dónde ver las que hay. */
export function PathLine({ list, starting }: { list: MyPath[] | null; starting: boolean }) {
  const mine = list?.find((p) => p.following);
  if (!mine && !(starting && list !== null && list.length > 0)) return null;
  const now = mine ? stepNow(mine) : null;
  return (
    <Link
      to="/cursos/rutas"
      className="border-box-line bg-box hover:border-brand flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-3 no-underline"
    >
      <Signpost aria-hidden="true" className="text-brand-ink size-6 shrink-0" />
      {mine ? (
        <span className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-6">
          <span className="font-semibold break-words">
            {now ? texts.home.step(now.title) : texts.home.done}
          </span>
          <span className="text-muted break-words">{texts.home.next(mine.name)}</span>
        </span>
      ) : (
        <span className="font-semibold">{texts.home.start}</span>
      )}
    </Link>
  );
}

/** El enlace desde los cursos. Sin rutas, no está. */
export function PathsLink() {
  const [list] = useLoad(myPaths.all, 'paths');
  return list && list.length > 0 ? (
    <Link to="/cursos/rutas" className={link}>
      {texts.link}
    </Link>
  ) : null;
}
