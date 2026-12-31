import { CalendarDays, Check as Tick, Mail, MapPin, Pause, Phone, Play, Plus } from 'lucide-react';
import { lazy, type ReactNode, Suspense, useContext, useEffect, useRef, useState } from 'react';

import type { LeadInput } from '../leads/api';
import { AskForm } from '../leads/AskForm';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { fileUrl, TextFiles } from '../ui/text/place';
import { readSite } from '../ui/text/sites';
import { SiteView } from '../ui/text/SiteView';
import { Words } from '../ui/live/Words';
import type { Item, Page, Section, Stock } from './api';
import { Courses, PlanCards, strip, type Wanted } from './Courses';
import { type PageEdit, useItems } from './Live';
import { blankItem, isStrong, listed } from './sections';
import { texts } from './texts';

const Media = lazy(() => import('../ui/text/Media').then((m) => ({ default: m.Media })));

const t = texts.page;
const l = texts.live;
const three = 'grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-3';
const card = 'border-line bg-surface text-ink rounded-2xl border p-5';

export type Ask = (lead: LeadInput) => Promise<unknown>;

/** Lo propio de cada sección, con la forma que se eligió. */
export function Inside({
  section,
  page,
  stock,
  edit,
  onAsk,
  onBuy,
  owner,
  send,
  country,
}: {
  section: Section;
  page: Page;
  stock: Stock;
  edit: PageEdit | undefined;
  onAsk: (wanted: Wanted | null) => void;
  onBuy: ((course: string) => void) | undefined;
  /** El nombre de la institución. */
  owner: string;
  /** Lo que se escribe en el formulario de la página. Sin él, es una muestra. */
  send: Ask | undefined;
  country: string | undefined;
}) {
  const { items, look, kind } = section;
  const own = useItems(section, edit);
  const centered = section.align === 'CENTER';
  /** Al final de una lista, agregar otro. */
  const more = edit && listed(section) && (edit.own || !['GALLERY', 'LOGOS'].includes(kind)) && (
    <button
      type="button"
      onClick={() => edit.onSection(section.id, { items: [...items, blankItem] })}
      disabled={items.length >= 30}
      className="border-muted text-brand-ink hover:bg-surface flex min-h-20 w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 font-semibold"
    >
      <Plus aria-hidden="true" className="size-5" />
      {l.more[kind as keyof typeof l.more]}
    </button>
  );
  /** Una lista con su forma. Mientras se arma, cada uno lleva cómo quitarlo. */
  const list = (className: string, show: (item: Item, i: number) => ReactNode, each = '') => (
    <ul className={`w-full ${className}`}>
      {items.map((item, i) => (
        <li key={i} className={`relative min-w-0 break-words ${each}`}>
          {own?.remove(i)}
          {show(item, i)}
        </li>
      ))}
      {more && <li>{more}</li>}
    </ul>
  );
  const words = (i: number, field: 'title' | 'detail' | 'text', hint: string, wide = false) =>
    own?.words(i, field, hint, wide ? 'w-full' : undefined) ?? items[i]?.[field];
  const has = (i: number, field: 'title' | 'detail' | 'text') =>
    own !== null || Boolean(items[i]?.[field]);

  switch (kind) {
    case 'COURSES': {
      const plans = page.sections.some((s) => s.kind === 'PLANS' && s.on) ? [] : stock.plans;
      return (
        <Courses
          stock={{ ...stock, plans }}
          all={section.all}
          show={section.show}
          whatsapp={page.whatsapp}
          {...(edit && { empty: l.noOutside })}
          {...{ look, owner, onAsk, onBuy }}
        />
      );
    }
    case 'PLANS':
      return <PlanCards plans={stock.plans} look={look} onAsk={onAsk} />;
    case 'WHY':
      if (look === 'TEXT') return null;
      return look === 'CARDS'
        ? list(three, (_, i) => (
            <div className={`${card} grid h-full content-start gap-2`}>
              <h3 className="text-lg font-bold">{words(i, 'title', l.reason)}</h3>
              {has(i, 'text') && <p>{words(i, 'text', l.explain, true)}</p>}
            </div>
          ))
        : list('grid gap-4 text-left @2xl:grid-cols-2', (_, i) => (
            <div className="flex gap-3">
              <Tick aria-hidden="true" className="text-brand-ink mt-0.5 size-6 shrink-0" />
              <div className="min-w-0">
                <h3 className="font-bold">{words(i, 'title', l.reason)}</h3>
                {has(i, 'text') && <p>{words(i, 'text', l.explain, true)}</p>}
              </div>
            </div>
          ));
    case 'STATS':
      return list(
        `grid gap-4 grid-cols-2 @3xl:grid-cols-4 ${look === 'LINES' ? '@3xl:divide-line @3xl:divide-x' : ''}`,
        (_, i) => (
          <div className={look === 'CARDS' ? `${card} h-full` : look === 'LINES' ? 'px-4' : ''}>
            <p className="font-display text-4xl font-bold @3xl:text-5xl">
              {words(i, 'title', l.number)}
            </p>
            <p>{words(i, 'detail', l.counts)}</p>
          </div>
        ),
      );
    case 'LOGOS':
      return list(
        look === 'STRIP'
          ? strip.replace('*:w-72', '*:w-40')
          : look === 'CARDS'
            ? 'grid grid-cols-2 gap-4 @2xl:grid-cols-4'
            : `flex flex-wrap items-center gap-x-10 gap-y-6 ${centered ? 'justify-center' : ''}`,
        (item, i) => (
          <div
            className={
              look === 'CARDS'
                ? 'border-line bg-label grid h-28 place-items-center rounded-2xl border p-4'
                : 'bg-label grid h-20 place-items-center rounded-xl p-2'
            }
          >
            {item.image ? (
              <Photo id={item.image} alt={item.title ?? ''} className="max-h-full object-contain" />
            ) : (
              <span className="bg-line h-10 w-28 rounded-lg" />
            )}
            {own && (
              <span className="grid justify-items-center gap-1">
                {own.words(i, 'title', l.logoName)}
                {own.photo(i)}
              </span>
            )}
          </div>
        ),
      );
    case 'EVENTS': {
      const when = (i: number) => (
        <p className="text-brand-ink flex items-center gap-2 font-semibold">
          <CalendarDays aria-hidden="true" className="size-5 shrink-0" />
          {words(i, 'detail', l.when)}
        </p>
      );
      const about = (i: number) => (
        <>
          <h3 className="text-lg font-bold">{words(i, 'title', l.event)}</h3>
          {has(i, 'text') && (
            <p className="whitespace-pre-line">{words(i, 'text', l.about, true)}</p>
          )}
        </>
      );
      if (look === 'CARDS')
        return list(three, (_, i) => (
          <div className={`${card} grid h-full content-start gap-2`}>
            {when(i)}
            {about(i)}
          </div>
        ));
      return list(
        look === 'LINE'
          ? 'border-brand-ink ml-2 grid gap-6 border-l-4 pl-6 text-left'
          : 'divide-line border-line grid divide-y border-y text-left',
        (_, i) => (
          <div
            className={
              look === 'LINE' ? 'grid gap-1' : 'grid gap-1 py-4 @2xl:grid-cols-[14rem_1fr]'
            }
          >
            {look === 'LINE' && (
              <span
                aria-hidden="true"
                className="bg-brand absolute top-1 -left-[2.15rem] size-5 border-surface rounded-full border-4"
              />
            )}
            {when(i)}
            <div className="grid gap-1">{about(i)}</div>
          </div>
        ),
      );
    }
    case 'TEACHERS': {
      const about = (i: number) => (
        <>
          <h3 className="font-bold">{words(i, 'title', l.name)}</h3>
          {has(i, 'detail') && <p className="text-muted">{words(i, 'detail', l.does)}</p>}
          {has(i, 'text') && (
            <p className="mt-1 whitespace-pre-line">{words(i, 'text', l.about)}</p>
          )}
          {own?.photo(i)}
        </>
      );
      if (look === 'ROW')
        return list(three, (item, i) => (
          <div className="flex items-start gap-4 text-left">
            {item.image && (
              <Photo id={item.image} alt="" className="size-20 shrink-0 rounded-xl object-cover" />
            )}
            <div className="min-w-0">{about(i)}</div>
          </div>
        ));
      if (look === 'ROUND')
        return list('grid gap-6 text-center grid-cols-2 @3xl:grid-cols-4', (item, i) => (
          <div className="grid justify-items-center gap-1">
            {item.image ? (
              <Photo id={item.image} alt="" className="size-32 rounded-full object-cover" />
            ) : (
              <span className="bg-line size-32 rounded-full" />
            )}
            {about(i)}
          </div>
        ));
      return list(three, (item, i) => (
        <div className="border-line bg-surface text-ink h-full overflow-hidden rounded-2xl border text-left">
          {item.image ? (
            <Photo id={item.image} alt="" className="aspect-[4/3] w-full object-cover" />
          ) : (
            own && <span className="bg-line block aspect-[4/3] w-full" />
          )}
          <div className="p-5">{about(i)}</div>
        </div>
      ));
    }
    case 'REVIEWS': {
      const big = look === 'QUOTE';
      return list(
        big ? 'grid gap-8' : look === 'STRIP' ? strip : three,
        (item, i) => (
          <figure
            className={big ? 'grid gap-3' : `${card} grid h-full content-between gap-3 text-left`}
          >
            <blockquote className={`whitespace-pre-line ${big ? 'text-2xl leading-snug' : ''}`}>
              {words(i, 'text', l.said, true)}
            </blockquote>
            <figcaption>
              <b>{words(i, 'title', l.who)}</b>
              {has(i, 'detail') && (
                <span className="text-muted block">{words(i, 'detail', l.does)}</span>
              )}
              {own && (
                <Check checked={item.allowed} onChange={(e) => own.allow(i, e.target.checked)}>
                  {l.allowed}
                </Check>
              )}
            </figcaption>
          </figure>
        ),
        big ? '' : '',
      );
    }
    case 'FAQ':
      if (look === 'FOLD' && !own)
        return (
          <div className="divide-line border-line w-full max-w-3xl divide-y border-y text-left">
            {items.map((item, i) => (
              <details key={i}>
                <summary className="min-h-12 cursor-pointer content-center py-2 font-semibold break-words">
                  {item.title}
                </summary>
                <p className="max-w-prose pb-4 break-words whitespace-pre-line">{item.text}</p>
              </details>
            ))}
          </div>
        );
      return list(
        look === 'OPEN'
          ? 'grid gap-x-10 gap-y-6 text-left @2xl:grid-cols-2'
          : look === 'CARDS'
            ? 'grid gap-4 text-left @2xl:grid-cols-2'
            : 'grid w-full max-w-3xl gap-4 text-left',
        (_, i) => (
          <div className={look === 'OPEN' ? '' : `${card} h-full`}>
            <h3 className="font-semibold">{words(i, 'title', l.ask, true)}</h3>
            <p className="whitespace-pre-line">{words(i, 'text', l.answer, true)}</p>
          </div>
        ),
      );
    case 'GALLERY':
      return (
        <ul
          className={
            look === 'STRIP'
              ? strip
              : `grid grid-cols-2 gap-3 @3xl:grid-cols-3 ${look === 'MOSAIC' ? '[&>li:first-child]:col-span-2 [&>li:first-child]:row-span-2' : ''}`
          }
        >
          {items.map(
            (item, i) =>
              (own ?? item.image) && (
                <li key={i} className="relative grid content-start gap-2">
                  {own?.remove(i)}
                  {item.image ? (
                    <Photo
                      id={item.image}
                      alt={item.title ?? ''}
                      className={`w-full rounded-xl object-cover ${look === 'MOSAIC' && !own ? 'h-full min-h-32' : 'aspect-[4/3]'}`}
                    />
                  ) : (
                    <span className="bg-line aspect-[4/3] w-full rounded-xl" />
                  )}
                  {own?.photo(i)}
                  {own && <span>{own.words(i, 'title', l.shows)}</span>}
                </li>
              ),
          )}
          {more && <li>{more}</li>}
        </ul>
      );
    case 'CAMPUSES':
      return (
        <ul className={three}>
          {stock.campuses.map((campus) => (
            <li
              key={campus.name}
              className={`flex min-w-0 gap-3 text-left ${look === 'CARDS' ? card : ''}`}
            >
              <MapPin aria-hidden="true" className="text-brand-ink mt-0.5 size-5 shrink-0" />
              <span className="min-w-0 break-words">
                <b>{campus.name}</b>
                {campus.address && <span className="block">{campus.address}</span>}
              </span>
            </li>
          ))}
        </ul>
      );
    case 'VIDEO':
      return <Film section={section} edit={edit} />;
    case 'MAP':
      return (
        <div
          className={`w-full ${look === 'SIDE' ? 'grid items-start gap-6 @3xl:grid-cols-[1fr_2fr]' : ''}`}
        >
          {look === 'SIDE' && (
            <div className="grid justify-items-start gap-1 text-left">
              <Reach page={page} stock={stock} onAsk={onAsk} />
            </div>
          )}
          <SiteView
            url={`https://www.google.com/maps?q=${encodeURIComponent(page.address ?? '')}&output=embed`}
          />
        </div>
      );
    case 'ASK':
      return (
        <div
          className={`text-ink w-full max-w-xl text-left ${look === 'BOX' || isStrong(section) ? 'border-line bg-surface rounded-2xl border p-5 @xl:p-8' : ''}`}
        >
          <div inert={send === undefined}>
            <AskForm country={country} send={send ?? (() => Promise.resolve())} />
          </div>
        </div>
      );
    case 'CONTACT':
      return <ContactRows {...{ section, page, stock, onAsk, edit }} />;
    default:
      return null;
  }
}

function Photo({ id, alt, className }: { id: string; alt: string; className: string }) {
  const base = useContext(TextFiles);
  return <img src={fileUrl(base, id)} alt={alt} loading="lazy" className={className} />;
}

/** El video de la sección. Mientras se arma, aquí mismo se pega su enlace. */
function Film({ section, edit }: { section: Section; edit: PageEdit | undefined }) {
  const site = section.link ? readSite(section.link) : null;
  return (
    <div className="grid w-full max-w-4xl gap-3 text-left">
      {section.link &&
        (site ? (
          <SiteView url={site.url} />
        ) : (
          <Suspense fallback={<div className="bg-soft aspect-video rounded-xl" />}>
            <Media video={section.link} />
          </Suspense>
        ))}
      {edit && (
        <div className="bg-surface text-ink rounded-xl p-3">
          <Field
            label={l.video}
            hint={l.videoHint}
            type="url"
            maxLength={500}
            value={section.link ?? ''}
            onChange={(e) =>
              edit.onSection(section.id, { link: e.target.value || null }, `${section.id}.link`)
            }
          />
        </div>
      )}
    </div>
  );
}

const row = 'flex min-h-11 items-center gap-3 min-w-0 break-words';
const icon = 'text-brand-ink size-5 shrink-0';

function Reach({
  page,
  stock,
  onAsk,
}: {
  page: Page;
  stock: Stock;
  onAsk: (wanted: Wanted | null) => void;
}) {
  return (
    <>
      {page.phone && (
        <a href={`tel:${page.phone.replace(/[^0-9+]/g, '')}`} className={row}>
          <Phone aria-hidden="true" className={icon} /> {page.phone}
        </a>
      )}
      {page.email && (
        <a href={`mailto:${page.email}`} className={row}>
          <Mail aria-hidden="true" className={icon} />
          <span className="min-w-0 break-all">{page.email}</span>
        </a>
      )}
      {page.address && (
        <p className={row}>
          <MapPin aria-hidden="true" className={icon} /> {page.address}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
        {stock.sells && <Button onClick={() => onAsk(null)}>{t.ask}</Button>}
        {page.whatsapp && (
          <a
            href={`https://wa.me/${page.whatsapp}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 items-center font-semibold"
          >
            {t.whatsapp}
          </a>
        )}
      </div>
    </>
  );
}

function ContactRows({
  section,
  page,
  stock,
  onAsk,
  edit,
}: {
  section: Section;
  page: Page;
  stock: Stock;
  onAsk: (wanted: Wanted | null) => void;
  edit: PageEdit | undefined;
}) {
  const box = section.look === 'CARDS' ? `${card} w-full max-w-xl` : '';
  if (!edit)
    return (
      <div className={`grid justify-items-start gap-1 text-left ${box}`}>
        <Reach page={page} stock={stock} onAsk={onAsk} />
      </div>
    );
  return (
    <div className={`grid justify-items-start gap-1 text-left ${box}`}>
      {(
        [
          ['phone', Phone, 20],
          ['email', Mail, 254],
          ['address', MapPin, 200],
        ] as const
      ).map(([field, Icon, max]) => (
        <span key={field} className={row}>
          <Icon aria-hidden="true" className={icon} />
          <Words
            label={l.contact[field]}
            placeholder={l.contact[field]}
            value={page[field] ?? ''}
            maxLength={max}
            onChange={(text) => edit.onPage({ [field]: text }, field)}
          />
        </span>
      ))}
    </div>
  );
}

const still = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Las fotos de fondo de una portada, una tras otra. Se pueden detener, y no se mueven para quien pidió menos movimiento. */
export function Slides({ photos }: { photos: string[] }) {
  const [at, setAt] = useState(0);
  const [moving, setMoving] = useState(() => !still());
  const count = photos.length;
  useEffect(() => {
    if (!moving || count < 2) return;
    const timer = setInterval(() => setAt((n) => (n + 1) % count), 6000);
    return () => clearInterval(timer);
  }, [moving, count]);
  return (
    <>
      <div aria-hidden="true" className="absolute inset-0 -z-20">
        {photos.map((id, i) => (
          <Photo
            key={id}
            id={id}
            alt=""
            className={`absolute inset-0 size-full object-cover transition-opacity duration-1000 motion-reduce:transition-none ${i === at % count ? '' : 'opacity-0'}`}
          />
        ))}
      </div>
      <div className="bg-hero/80 absolute inset-0 -z-10" />
      {count > 1 && (
        <button
          type="button"
          aria-label={moving ? t.stopPhotos : t.playPhotos}
          onClick={() => setMoving(!moving)}
          className="bg-surface text-ink absolute right-4 bottom-4 grid size-11 place-items-center rounded-full"
        >
          {moving ? (
            <Pause aria-hidden="true" className="size-5" />
          ) : (
            <Play aria-hidden="true" className="size-5" />
          )}
        </button>
      )}
    </>
  );
}

/** Aparece con suavidad al llegar a ella. Si algo falla, se ve igual. */
export function Appear({ on, children }: { on: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const box = ref.current;
    if (!on || !box || still() || !('IntersectionObserver' in window)) return;
    // Lo que ya está a la vista no parpadea
    if (box.getBoundingClientRect().top < window.innerHeight) return;
    setHidden(true);
    const watch = new IntersectionObserver(
      ([seen]) => {
        if (!seen?.isIntersecting) return;
        setHidden(false);
        watch.disconnect();
      },
      { rootMargin: '0px 0px -10% 0px' },
    );
    watch.observe(box);
    return () => watch.disconnect();
  }, [on]);
  if (!on) return children;
  return (
    <div
      ref={ref}
      className={`transition duration-700 motion-reduce:transition-none ${hidden ? 'translate-y-6 opacity-0' : ''}`}
    >
      {children}
    </div>
  );
}
