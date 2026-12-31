import { MessageCircle, Share2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { ArtCredit, CourseArt } from '../courses/CourseArt';
import { factsOf } from '../courses/facts';
import { texts as courseTexts } from '../courses/texts';
import { plainDay } from '../dates';
import { eachPart, money, type WebBundle, type WebCourse } from '../sales/api';
import { texts as moduleTexts } from '../sales/moduleTexts';
import { PlanDetail } from '../sales/PlanDetail';
import { texts as sale } from '../sales/texts';
import { hrefOf } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { plain } from '../ui/plain';
import type { Shown, Stock } from './api';
import { SHOWN } from './sections';
import { texts } from './texts';

const t = texts.page;
const c = courseTexts.card;
const box = 'border-line bg-surface grid content-start gap-3 rounded-2xl border p-5';
const grid = 'grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-3';
/** En una fila que se desliza con el dedo o con las flechas del teclado. */
export const strip =
  'flex snap-x gap-4 overflow-x-auto pb-3 *:w-72 *:max-w-[85%] *:shrink-0 *:snap-start';
export type Wanted = { id: string; title: string; bundle: boolean };

/** Lo que lleva cada tarjeta de curso. */
interface Card {
  show: Shown[];
  /** El número de la institución, si lo escribió. */
  whatsapp: string | null;
  owner: string;
  onAsk: (wanted: Wanted) => void;
  onBuy: ((course: string) => void) | undefined;
  /** Hay dónde recibir una consulta. */
  asks: boolean;
}

/** Los cursos, los planes y los paquetes que se venden, tal como están en el catálogo. */
export function Courses({
  stock: { sells, courses, bundles, plans },
  all,
  look = 'GRID',
  show = SHOWN,
  whatsapp = null,
  owner = '',
  empty = t.noCourses,
  onAsk,
  onBuy,
}: {
  stock: Stock;
  all: boolean;
  look?: string;
  /** Qué se dice si no hay ninguno. */
  empty?: string;
} & Pick<Card, 'onAsk'> &
  Partial<Card>) {
  const say = useSay();
  const priced = show.includes('PRICE');
  const card = { look, show, whatsapp, owner, onAsk, onBuy, asks: sells };
  const featured = courses.filter((one) => one.featured);
  // Sin ninguno destacado se ven todos: la sección no puede quedar vacía por eso
  const whole = all || featured.length === 0;
  if (courses.length + bundles.length + plans.length === 0) return <p>{say(empty)}</p>;
  if (!whole) return <CourseCards title={null} courses={featured} {...card} />;
  return (
    <div className="grid gap-6">
      <CourseCards title={null} courses={featured} {...card} />
      {plans.length > 0 && (
        <section className="grid gap-3">
          <h3 className="text-xl font-bold">{sale.catalog.plans}</h3>
          <PlanCards
            plans={priced ? plans : plans.map((p) => ({ ...p, price: null }))}
            onAsk={onAsk}
          />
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
                {priced && <Price item={bundle} />}
                <Button
                  look="plain"
                  className="justify-self-start"
                  aria-label={`${t.want}: ${bundle.title}`}
                  onClick={() => onAsk({ ...bundle, bundle: true })}
                >
                  {t.want}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <CourseCards
        {...card}
        title={
          featured.length > 0
            ? say(sale.catalog.others)
            : bundles.length + plans.length > 0
              ? say(sale.catalog.single)
              : null
        }
        courses={courses.filter((one) => !one.featured)}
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

/** Las tarjetas de los cursos, con lo que la institución eligió contar. */
function CourseCards({
  title,
  look,
  courses,
  ...card
}: Card & { look: string; title: string | null; courses: WebCourse[] }) {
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
          <CourseCard
            key={course.id}
            course={course}
            look={look}
            asked={course.id === asked}
            {...card}
          />
        ))}
      </ul>
    </section>
  );
}

function CourseCard({
  course,
  look,
  asked,
  show,
  whatsapp,
  owner,
  onAsk,
  onBuy,
  asks,
}: Card & { course: WebCourse; look: string; asked: boolean }) {
  const content = useRef<HTMLDetailsElement>(null);
  const want = useRef<HTMLDivElement>(null);
  const has = (what: Shown) => show.includes(what);
  /** Tocar la imagen o el nombre abre «Qué trae» y lleva al botón. */
  const open = () => {
    if (content.current) content.current.open = true;
    want.current?.querySelector('button')?.focus();
  };
  const above = [
    has('CATEGORY') && course.category,
    has('LEVEL') && course.difficulty && c.difficulties[course.difficulty],
  ]
    .filter(Boolean)
    .join(' · ');
  const facts = factsOf({
    sections: has('MODULES') ? course.sections.length : 0,
    hours: has('HOURS') ? course.hours : null,
    mode: has('MODE') ? course.mode : null,
    starts_on: has('START') ? course.starts_on : null,
  });
  const more = [
    has('ACCESS') && course.access_days && t.access(course.access_days),
    has('ACCESS') && course.ends_on && t.ends(plainDay(course.ends_on)),
    has('CERTIFICATE') && course.certificate && t.certificate,
  ].filter(Boolean);
  const goals = has('GOALS')
    ? (course.goals ?? '').split('\n').filter((line) => line.trim() !== '')
    : [];
  return (
    <li
      id={`curso-${course.id}`}
      className={`group ${box} text-ink text-left scroll-mt-20 ${look === 'LIST' && has('IMAGE') ? '@2xl:grid-cols-[16rem_1fr] @2xl:[&>*:first-child]:row-span-6' : ''} ${asked ? 'outline-brand-ink outline-3' : ''}`}
    >
      {has('IMAGE') && (
        // La imagen es adorno: con teclado o lector de pantalla se llega por el nombre, una sola vez
        <span aria-hidden="true" data-art="" onClick={open} className="block cursor-pointer">
          <CourseArt
            course={course}
            className={`-mx-5 -mt-5 mb-1 rounded-t-[14px] ${look === 'LIST' ? '@2xl:mr-1 @2xl:rounded-tr-none @2xl:rounded-br-[14px]' : ''}`}
          />
        </span>
      )}
      <span className="grid gap-0.5">
        {above && <span className="text-muted text-[0.9375rem] break-words">{above}</span>}
        <h3 className="text-xl leading-snug font-bold">
          <button
            type="button"
            onClick={open}
            className="min-h-11 max-w-full cursor-pointer text-left break-words group-has-[[data-art]:hover]:underline hover:underline"
          >
            {course.title}
          </button>
        </h3>
        {facts && <span className="text-[0.9375rem]">{facts}</span>}
        {has('TEACHER') && course.teachers !== undefined && course.teachers.length > 0 && (
          <span className="text-[0.9375rem] break-words">{t.teachers(course.teachers)}</span>
        )}
        {more.length > 0 && <span className="text-[0.9375rem]">{more.join(' · ')}</span>}
        {has('IMAGE') && <ArtCredit course={course} />}
      </span>
      {goals.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer content-center font-semibold">
            {c.goals}
          </summary>
          <ul className="grid list-disc gap-1 pb-2 pl-5">
            {goals.map((goal) => (
              <li key={goal} className="break-words">
                {goal}
              </li>
            ))}
          </ul>
        </details>
      )}
      {has('SUMMARY') && course.summary && (
        <p className="text-muted line-clamp-6 break-words">{plain(course.summary)}</p>
      )}
      {has('CONTENT') && course.sections.length > 0 && (
        <details ref={content}>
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
      {has('FREE') && course.free > 0 && <p>{sale.catalog.free(course.free)}</p>}
      <div className="grid justify-items-start gap-2 self-end">
        {has('PRICE') && <Price item={course} />}
        {has('SEATS') && course.closed && <span className="font-semibold">{course.closed}</span>}
        <div ref={want} className="flex flex-wrap items-center gap-2">
          {asks && (
            <Button
              look="plain"
              aria-label={`${t.want}: ${course.title}`}
              onClick={() => onAsk({ ...course, bundle: false })}
            >
              {t.want}
            </Button>
          )}
          {has('PRICE') && course.buy && onBuy && (
            <Button
              aria-label={`${sale.catalog.buy}: ${course.title}`}
              onClick={() => onBuy(course.id)}
            >
              {sale.catalog.buy}
            </Button>
          )}
        </div>
        {whatsapp && (
          <a
            href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(t.hello(course.title, owner))}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${t.askWhatsapp}: ${course.title}`}
            className="text-brand-ink inline-flex min-h-11 items-center gap-2 font-semibold"
          >
            <MessageCircle aria-hidden="true" className="size-5 shrink-0" /> {t.askWhatsapp}
          </a>
        )}
        <Share id={course.id} title={course.title} />
      </div>
    </li>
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

function Price({ item }: { item: WebCourse | WebBundle }) {
  if (item.price === null) return null;
  const plan = 'modules' in item ? item.modules : null;
  // Una sola línea: el calendario se ve al comprar
  if (plan)
    return (
      <p>
        <b className="text-2xl">{moduleTexts.from(money(plan.start))}</b> {moduleTexts.toStart} ·{' '}
        {moduleTexts.whole(money(plan.total), item.parts - 1)}
      </p>
    );
  return (
    <div className="grid justify-items-start gap-2">
      <span className="text-2xl font-bold">
        {'with_key' in item && item.with_key != null ? sale.catalog.gratis : money(item.price)}
      </span>
      {item.parts > 1 && (
        <span>{sale.catalog.upTo(item.parts, money(eachPart(item.price, item.parts)[0]))}</span>
      )}
    </div>
  );
}
