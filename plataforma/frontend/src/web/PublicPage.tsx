import { Mail, MapPin, Phone } from 'lucide-react';
import { type ReactNode, useContext } from 'react';

import { useSay } from '../template';
import { BOOK_PATH, texts as support } from '../support/texts';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { RichText } from '../ui/RichText';
import { fileUrl, TextFiles } from '../ui/text/place';
import { type Goes, NETWORKS, type Page, type Section, type Stock } from './api';
import { Courses, type Wanted } from './Courses';
import { hasContent, menuName } from './sections';
import { texts } from './texts';

const t = texts.page;
const wide = 'mx-auto w-full max-w-6xl px-5';
const anchor = (section: Section) => `parte-${section.id}`;
const show = (section: Section | undefined) =>
  section && document.getElementById(anchor(section))?.scrollIntoView({ behavior: 'smooth' });

/** La página de una institución. La misma para quien la visita y para la vista previa de quien la edita. */
export function PublicPage({
  owner,
  page,
  stock,
  preview = false,
  onAsk,
  onEnter,
  onLegal,
}: {
  owner: { name: string; logo: string | null };
  page: Page;
  stock: Stock;
  /** Dice también qué secciones no se publican por estar vacías. */
  preview?: boolean;
  /** Null: una consulta de cualquier cosa. */
  onAsk: (wanted: Wanted | null) => void;
  onEnter: () => void;
  onLegal: (which: 'terms' | 'privacy') => void;
}) {
  const say = useSay();
  const base = useContext(TextFiles);
  const shown = page.sections.filter((s) => s.on && (preview || hasContent(s, page, stock)));
  const of = (kind: Section['kind']) => shown.find((s) => s.kind === kind);
  const whatsapp = page.whatsapp && `https://wa.me/${page.whatsapp}`;
  const go: Record<Goes, (() => void) | null> = {
    COURSES: of('COURSES') ? () => show(of('COURSES')) : null,
    CONTACT: stock.sells ? () => onAsk(null) : of('CONTACT') ? () => show(of('CONTACT')) : null,
    WHATSAPP: whatsapp ? () => window.open(whatsapp, '_blank', 'noopener') : null,
    ENTER: onEnter,
  };
  const call = (section: Section, look: string): ReactNode => {
    const press = go[section.to];
    return (
      section.button &&
      press && (
        <button
          type="button"
          onClick={press}
          className={`rounded-button min-h-12 max-w-full justify-self-start px-6 font-semibold break-words hover:brightness-110 ${look}`}
        >
          {section.button}
        </button>
      )
    );
  };
  const menu = shown.filter((s) => s.menu);
  const social = NETWORKS.flatMap((n) => (page[n] ? [[n, page[n]] as const] : []));
  let band = 0;

  return (
    <div className="bg-surface text-ink @container">
      <header className="border-line border-b">
        <div className={`${wide} flex flex-wrap items-center gap-x-6 gap-y-1 py-3`}>
          <span className="flex min-w-0 flex-1 items-center gap-3">
            {owner.logo && (
              <img
                src={owner.logo}
                alt=""
                className="bg-label max-h-11 max-w-28 rounded-lg object-contain p-0.5"
              />
            )}
            <b className="font-display min-w-0 text-lg leading-tight break-words">{owner.name}</b>
          </span>
          {menu.length > 0 && (
            <nav
              aria-label={t.menu}
              className="order-3 flex w-full flex-wrap gap-x-5 @xl:order-none @xl:ml-auto @xl:w-auto"
            >
              {menu.map((section) => (
                <a
                  key={section.id}
                  href={`#${anchor(section)}`}
                  onClick={(e) => {
                    e.preventDefault();
                    show(section);
                  }}
                  className="flex min-h-11 items-center no-underline hover:underline"
                >
                  {say(menuName(section))}
                </a>
              ))}
            </nav>
          )}
          <Button look="plain" className="min-h-11 px-4" onClick={onEnter}>
            {t.enter}
          </Button>
        </div>
      </header>

      <main>
        {shown.map((section) => {
          const full = hasContent(section, page, stock);
          if (section.kind === 'HERO')
            return (
              <section
                key={section.id}
                id={anchor(section)}
                className="bg-hero text-hero-ink relative isolate overflow-hidden"
              >
                {section.image && (
                  <>
                    <img
                      src={fileUrl(base, section.image)}
                      alt=""
                      className="absolute inset-0 -z-20 size-full object-cover"
                    />
                    <div className="bg-hero/80 absolute inset-0 -z-10" />
                  </>
                )}
                <div className={`${wide} grid content-center gap-4 py-12 @3xl:min-h-90 @3xl:py-16`}>
                  <h1 className="max-w-[22ch] text-4xl font-bold text-balance break-words @3xl:text-5xl">
                    {section.title ?? owner.name}
                  </h1>
                  {section.text && (
                    <div className="max-w-prose text-lg [&_a]:text-inherit">
                      <RichText text={section.text} />
                    </div>
                  )}
                  {call(section, 'bg-accent text-on-accent mt-2')}
                </div>
              </section>
            );
          return (
            <section
              key={section.id}
              id={anchor(section)}
              className={band++ % 2 === 1 ? 'bg-soft' : ''}
            >
              <div className={`${wide} grid gap-4 py-8 @3xl:py-11`}>
                {section.title && (
                  <h2 className="text-2xl font-bold break-words @3xl:text-3xl">{section.title}</h2>
                )}
                {full ? (
                  <>
                    <div
                      className={
                        section.image && section.text
                          ? 'grid items-start gap-6 @3xl:grid-cols-2'
                          : 'contents'
                      }
                    >
                      {section.text && (
                        <div className="max-w-prose min-w-0">
                          <RichText text={section.text} />
                        </div>
                      )}
                      {section.image && (
                        <img
                          src={fileUrl(base, section.image)}
                          alt=""
                          loading="lazy"
                          className="max-h-120 w-full max-w-3xl rounded-2xl object-cover"
                        />
                      )}
                    </div>
                    <Inside {...{ section, page, stock, onAsk }} />
                    {call(section, 'bg-brand text-on-brand')}
                  </>
                ) : (
                  <p className="border-line text-muted rounded-xl border border-dashed p-4">
                    {section.kind === 'CAMPUSES' ? t.noCampuses : t.empty}
                  </p>
                )}
              </div>
            </section>
          );
        })}
      </main>

      <footer className="bg-frame text-frame-ink">
        <div className={`${wide} grid gap-2 py-5`}>
          {page.foot && <p className="max-w-prose break-words whitespace-pre-line">{page.foot}</p>}
          {social.length > 0 && (
            <nav aria-label={t.social} className="flex flex-wrap gap-x-5">
              {social.map(([network, url]) => (
                <a
                  key={network}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-11 items-center"
                >
                  {texts.networks[network]}
                </a>
              ))}
            </nav>
          )}
          <div className="flex flex-wrap gap-x-5">
            {(['terms', 'privacy'] as const).map(
              (which) =>
                page[which] && (
                  <button
                    key={which}
                    type="button"
                    className="min-h-11 underline"
                    onClick={() => onLegal(which)}
                  >
                    {t[which]}
                  </button>
                ),
            )}
            <Link to={BOOK_PATH} className="flex min-h-11 items-center">
              {support.book.title}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

/** Lo propio de cada sección. */
function Inside({
  section,
  page,
  stock,
  onAsk,
}: {
  section: Section;
  page: Page;
  stock: Stock;
  onAsk: (wanted: Wanted | null) => void;
}) {
  const base = useContext(TextFiles);
  const { items } = section;
  const three = 'grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-3';
  switch (section.kind) {
    case 'COURSES':
      return <Courses stock={stock} all={section.all} onAsk={onAsk} />;
    case 'TEACHERS':
      return (
        <ul className={three}>
          {items.map((item, i) => (
            <li key={i} className="flex min-w-0 items-start gap-4">
              {item.image && (
                <img
                  src={fileUrl(base, item.image)}
                  alt=""
                  loading="lazy"
                  className="size-20 shrink-0 rounded-xl object-cover"
                />
              )}
              <div className="min-w-0 break-words">
                <h3 className="font-bold">{item.title}</h3>
                {item.detail && <p className="text-muted">{item.detail}</p>}
                {item.text && <p className="mt-1 whitespace-pre-line">{item.text}</p>}
              </div>
            </li>
          ))}
        </ul>
      );
    case 'REVIEWS':
      return (
        <ul className={three}>
          {items.map((item, i) => (
            <li key={i}>
              <figure className="border-line bg-surface grid h-full content-between gap-3 rounded-2xl border p-5 break-words">
                <blockquote className="whitespace-pre-line">{item.text}</blockquote>
                <figcaption>
                  <b>{item.title}</b>
                  {item.detail && <span className="text-muted block">{item.detail}</span>}
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      );
    case 'FAQ':
      return (
        <div className="divide-line border-line max-w-3xl divide-y border-y">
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
    case 'GALLERY':
      return (
        <ul className="grid grid-cols-2 gap-3 @3xl:grid-cols-3">
          {items.map(
            (item, i) =>
              item.image && (
                <li key={i}>
                  <img
                    src={fileUrl(base, item.image)}
                    alt={item.title ?? ''}
                    loading="lazy"
                    className="aspect-[4/3] w-full rounded-xl object-cover"
                  />
                </li>
              ),
          )}
        </ul>
      );
    case 'CAMPUSES':
      return (
        <ul className={three}>
          {stock.campuses.map((campus) => (
            <li key={campus.name} className="flex min-w-0 gap-3">
              <MapPin aria-hidden="true" className="text-brand-ink mt-0.5 size-5 shrink-0" />
              <span className="min-w-0 break-words">
                <b>{campus.name}</b>
                {campus.address && <span className="block">{campus.address}</span>}
              </span>
            </li>
          ))}
        </ul>
      );
    case 'CONTACT': {
      const row = 'flex min-h-11 items-center gap-3 min-w-0 break-words';
      const icon = 'text-brand-ink size-5 shrink-0';
      return (
        <div className="grid justify-items-start gap-1">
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
        </div>
      );
    }
    default:
      return null;
  }
}
