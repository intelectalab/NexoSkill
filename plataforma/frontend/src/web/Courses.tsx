import { Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Cover } from '../courses/Cover';
import { eachPart, money, type WebBundle, type WebCourse } from '../sales/api';
import { texts as moduleTexts } from '../sales/moduleTexts';
import { PlanDetail } from '../sales/PlanDetail';
import { PlanRules, PlanTable } from '../sales/PlanTable';
import { texts as sale } from '../sales/texts';
import { hrefOf } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { plain } from '../ui/plain';
import type { Stock } from './api';
import { texts } from './texts';

const t = texts.page;
const box = 'border-line bg-surface grid content-start gap-3 rounded-2xl border p-5';
const grid = 'grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-3';
/** En una fila que se desliza con el dedo o con las flechas del teclado. */
export const strip =
  'flex snap-x gap-4 overflow-x-auto pb-3 *:w-72 *:max-w-[85%] *:shrink-0 *:snap-start';
export type Wanted = { id: string; title: string; bundle: boolean };

/** Los cursos, los planes y los paquetes que se venden, tal como están en el catálogo. */
export function Courses({
  stock: { courses, bundles, plans },
  all,
  look = 'GRID',
  onAsk,
}: {
  stock: Stock;
  all: boolean;
  look?: string;
  onAsk: (wanted: Wanted) => void;
}) {
  const say = useSay();
  const featured = courses.filter((c) => c.featured);
  // Sin ninguno destacado se ven todos: la sección no puede quedar vacía por eso
  const whole = all || featured.length === 0;
  if (courses.length + bundles.length + plans.length === 0) return <p>{say(t.noCourses)}</p>;
  if (!whole) return <CourseCards title={null} look={look} courses={featured} onAsk={onAsk} />;
  return (
    <div className="grid gap-6">
      <CourseCards title={null} look={look} courses={featured} onAsk={onAsk} />
      {plans.length > 0 && (
        <section className="grid gap-3">
          <h3 className="text-xl font-bold">{sale.catalog.plans}</h3>
          <PlanCards plans={plans} onAsk={onAsk} />
        </section>
      )}
      {bundles.length > 0 && (
        <section className="grid gap-3">
          <h3 className="text-xl font-bold">{sale.catalog.bundles}</h3>
          <ul className={grid}>
            {bundles.map((bundle) => (
              <li key={bundle.id} className={box}>
                <h4 className="font-display text-xl font-bold break-words">{bundle.title}</h4>
                {bundle.summary && <p className="text-muted break-words">{bundle.summary}</p>}
                <ul className="grid list-disc gap-1 pl-5">
                  {bundle.courses.map((course) => (
                    <li key={course} className="break-words">
                      {course}
                    </li>
                  ))}
                </ul>
                <Price item={bundle} onAsk={() => onAsk({ ...bundle, bundle: true })} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <CourseCards
        look={look}
        title={
          featured.length > 0
            ? say(sale.catalog.others)
            : bundles.length + plans.length > 0
              ? say(sale.catalog.single)
              : null
        }
        courses={courses.filter((c) => !c.featured)}
        onAsk={onAsk}
      />
    </div>
  );
}

/** Los planes por mes, con su precio. */
export function PlanCards({
  plans,
  look = 'GRID',
  onAsk,
}: {
  plans: Stock['plans'];
  look?: string;
  onAsk: (wanted: Wanted) => void;
}) {
  return (
    <ul className={look === 'STRIP' ? strip : grid}>
      {plans.map((plan) => (
        <li key={plan.id} className={`${box} text-ink text-left`}>
          <PlanDetail plan={plan} />
          <Button
            look="plain"
            className="justify-self-start"
            aria-label={`${t.want}: ${plan.title}`}
            onClick={() => onAsk({ ...plan, bundle: false })}
          >
            {t.want}
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** Las tarjetas de los cursos, con su portada y su precio. */
function CourseCards({
  title,
  look,
  courses,
  onAsk,
}: {
  look: string;
  title: string | null;
  courses: WebCourse[];
  onAsk: (wanted: Wanted) => void;
}) {
  const [asked] = useState(sharedCourse);
  useEffect(() => {
    if (asked) document.getElementById(`curso-${asked}`)?.scrollIntoView({ block: 'center' });
  }, [asked]);
  if (courses.length === 0) return null;
  return (
    <section className="grid gap-3">
      {title && <h3 className="text-xl font-bold">{title}</h3>}
      <ul className={look === 'STRIP' ? strip : look === 'LIST' ? 'grid gap-4' : grid}>
        {courses.map((course) => (
          <li
            key={course.id}
            id={`curso-${course.id}`}
            className={`${box} text-ink text-left scroll-mt-20 ${look === 'LIST' ? '@2xl:grid-cols-[16rem_1fr] @2xl:[&>*:first-child]:row-span-4' : ''} ${course.id === asked ? 'outline-brand-ink outline-3' : ''}`}
          >
            <Cover course={course} />
            {course.summary && (
              <p className="text-muted line-clamp-6 break-words">{plain(course.summary)}</p>
            )}
            {course.sections.length > 0 && (
              <details>
                <summary className="min-h-11 cursor-pointer content-center font-semibold">
                  {sale.catalog.content}
                </summary>
                <ul className="grid gap-2 pb-2">
                  {course.sections.map((section, i) => (
                    <li key={i} className="break-words">
                      {section.title}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {course.free > 0 && <p>{sale.catalog.free(course.free)}</p>}
            <Price
              item={course}
              closed={course.closed}
              onAsk={() => onAsk({ ...course, bundle: false })}
            />
            <Share id={course.id} title={course.title} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** El curso del enlace con que llegó. */
const sharedCourse = () => new URLSearchParams(window.location.search).get('curso');

/** Su enlace lleva a este curso, y al compartirlo se ve su nombre y su imagen. */
function Share({ id, title }: { id: string; title: string }) {
  const [state, setState] = useState<'copied' | 'manual' | null>(null);
  const url = `${window.location.origin}${hrefOf('/')}`.replace(/\/$/, '') + `?curso=${id}`;
  const share = () => {
    // En el celular se abre lo que tiene para compartir; en la computadora se copia
    if ('share' in navigator && window.matchMedia('(pointer: coarse)').matches) {
      void navigator.share({ title, url }).catch(() => undefined);
      return;
    }
    if (!('clipboard' in navigator)) return setState('manual');
    void navigator.clipboard.writeText(url).then(
      () => setState('copied'),
      () => setState('manual'),
    );
  };
  return (
    <div className="grid justify-items-start gap-1">
      <button
        type="button"
        aria-label={t.shareOf(title)}
        onClick={share}
        className="text-brand-ink inline-flex min-h-11 items-center gap-2 font-semibold"
      >
        <Share2 aria-hidden="true" className="size-5" /> {t.share}
      </button>
      {state && (
        <p role="status" className="text-[0.9375rem] break-all">
          {state === 'copied' ? t.copied : `${t.copyIt} ${url}`}
        </p>
      )}
    </div>
  );
}

function Price({
  item,
  closed = null,
  onAsk,
}: {
  item: WebCourse | WebBundle;
  /** Por qué no recibe a nadie más. */
  closed?: string | null | undefined;
  onAsk: () => void;
}) {
  const plan = 'modules' in item ? item.modules : null;
  return (
    <div className="grid justify-items-start gap-2 self-end">
      <span className="text-2xl font-bold">
        {'with_key' in item && item.with_key != null
          ? sale.catalog.gratis
          : plan
            ? moduleTexts.from(money(plan.start))
            : money(item.price)}
      </span>
      {plan && (
        <>
          <span>{moduleTexts.toStart}</span>
          <span className="text-muted">{moduleTexts.whole(money(plan.total), item.parts - 1)}</span>
          <details className="w-full">
            <summary className="min-h-11 cursor-pointer content-center font-semibold">
              {moduleTexts.buyer}
            </summary>
            <PlanTable parts={plan.calendar} total={plan.total} />
            <PlanRules plan={plan} />
          </details>
        </>
      )}
      {!plan && item.parts > 1 && (
        <span>{sale.catalog.upTo(item.parts, money(eachPart(item.price, item.parts)[0]))}</span>
      )}
      {closed && <span className="font-semibold">{closed}</span>}
      <Button look="plain" aria-label={`${t.want}: ${item.title}`} onClick={onAsk}>
        {t.want}
      </Button>
    </div>
  );
}
