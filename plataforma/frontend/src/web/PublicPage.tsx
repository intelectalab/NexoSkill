import { MessageCircle, Plus } from 'lucide-react';
import { type CSSProperties, type ReactNode, useContext } from 'react';

import { useSay } from '../template';
import { BOOK_PATH, texts as support } from '../support/texts';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { RichText } from '../ui/RichText';
import { fileUrl, TextFiles } from '../ui/text/place';
import { Swap } from '../ui/live/Swap';
import { Words } from '../ui/live/Words';
import { type Goes, NETWORKS, type Page, type Section, type Stock, type Tone } from './api';
import type { Wanted } from './Courses';
import { Around, type PageEdit, Prose, useItems, usePhoto } from './Live';
import { Appear, type Ask, Inside, Slides } from './Parts';
import { groundOf } from '../theme/brand';
import { blankItem, hasContent, menuName } from './sections';
import { texts } from './texts';

const t = texts.page;
const l = texts.live;
const wide = 'mx-auto w-full max-w-6xl px-5';
const SIZES: Record<Section['size'], string> = {
  S: 'py-5',
  M: 'py-8 @3xl:py-11',
  L: 'py-12 @3xl:py-20',
};
const HEROES: Record<Section['size'], string> = {
  S: 'py-8 @3xl:min-h-60',
  M: 'py-12 @3xl:min-h-90 @3xl:py-16',
  L: 'py-16 @3xl:min-h-130 @3xl:py-24',
};
/** Salen de los datos de la institución: aquí no hay nada que escribir. */
const FILLED: Section['kind'][] = ['CAMPUSES', 'COURSES', 'PLANS', 'MAP', 'ASK'];
const centered = (s: Section) => s.align === 'CENTER' || (s.kind === 'HERO' && s.look === 'CENTER');
const beside = (s: Section) => s.kind === 'HERO' && s.look === 'SIDE';
const slides = (s: Section) =>
  s.look === 'SLIDES'
    ? s.items.map((item) => item.image).filter((id): id is string => id !== null)
    : [];
/** Sobre un color fuerte, el botón va en otro que se distinga; sobre el acento o un color propio, al revés que su fondo. */
const BUTTONS: Partial<Record<Tone, string>> = {
  BRAND: 'bg-accent text-on-accent',
  DARK: 'bg-accent text-on-accent',
  ACCENT: 'bg-on-accent text-accent',
  OWN: 'bg-(--own-ink) text-(--own)',
};
/** El color que se eligió solo para esa sección, con la letra que se lee encima. */
const ownGround = ({ tone, color }: Section): CSSProperties | undefined => {
  if (tone !== 'OWN' || !color) return undefined;
  const { fill, ink } = groundOf(color);
  return { background: fill, color: ink, '--own': fill, '--own-ink': ink } as CSSProperties;
};
const anchor = (section: Section) => `parte-${section.id}`;
const show = (section: Section | undefined) =>
  section && document.getElementById(anchor(section))?.scrollIntoView({ behavior: 'smooth' });

/** La página de una institución. La misma para quien la visita y para la vista previa de quien la edita. */
export function PublicPage({
  owner,
  page,
  stock,
  preview = false,
  thumb = false,
  send,
  country,
  edit,
  onAsk,
  onBuy,
  onEnter,
  onLegal,
}: {
  owner: { name: string; logo: string | null };
  page: Page;
  stock: Stock;
  /** Dice también qué secciones no se publican por estar vacías. */
  preview?: boolean;
  /** Una muestra chiquita: lo que falta escribir se ve como un bosquejo. */
  thumb?: boolean;
  /** Lo que alguien escribe en el formulario de la página. */
  send?: Ask;
  country?: string | undefined;
  /** Mientras se arma: se toca cada cosa y se cambia ahí mismo. */
  edit?: PageEdit;
  /** Null: una consulta de cualquier cosa. */
  onAsk: (wanted: Wanted | null) => void;
  /** Sin él no se ofrece comprar: quien mira ya ingresó y no es alumno. */
  onBuy?: ((course: string) => void) | undefined;
  onEnter: () => void;
  onLegal: (which: 'terms' | 'privacy') => void;
}) {
  const say = useSay();
  const base = useContext(TextFiles);
  const photo = usePhoto();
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
    if (edit)
      return (
        ['HERO', 'WHY', 'TEXT'].includes(section.kind) && (
          <span
            className={`rounded-button min-h-12 max-w-full content-center px-6 ${centered(section) ? '' : 'justify-self-start'} font-semibold ${look} ${section.button ? '' : 'opacity-60'}`}
          >
            <Words
              label={l.button}
              placeholder={l.addButton}
              value={section.button ?? ''}
              maxLength={40}
              onChange={(button) => edit.onSection(section.id, { button }, `${section.id}.button`)}
            />
          </span>
        )
      );
    return (
      section.button &&
      press && (
        <button
          type="button"
          onClick={press}
          className={`rounded-button min-h-12 max-w-full px-6 font-semibold break-words hover:brightness-110 ${centered(section) ? '' : 'justify-self-start'} ${look}`}
        >
          {section.button}
        </button>
      )
    );
  };
  const titleOf = (section: Section, usual: string) =>
    edit ? (
      <Words
        label={l.titleOf(menuName(section))}
        placeholder={usual}
        value={section.title ?? ''}
        maxLength={120}
        onChange={(title) => edit.onSection(section.id, { title }, `${section.id}.title`)}
      />
    ) : (
      (section.title ?? usual)
    );
  const proseOf = (section: Section) =>
    edit && (
      <Prose
        text={section.text}
        label={l.textOf(menuName(section))}
        onChange={(text) => edit.onSection(section.id, { text }, `${section.id}.text`)}
      />
    );
  const photoOf = (section: Section, className?: string) =>
    edit?.own &&
    ['HERO', 'WHY', 'TEXT'].includes(section.kind) && (
      <Swap
        label={l.photoIn(menuName(section))}
        has={Boolean(section.image)}
        send={photo((image) => edit.onSection(section.id, { image }))}
        onRemove={() => edit.onSection(section.id, { image: null })}
        {...(className && { className })}
      />
    );
  /** Mientras se arma, cada sección lleva sus botones. */
  const part = (section: Section, i: number, drawn: ReactNode) =>
    edit ? (
      <Around
        key={section.id}
        edit={edit}
        section={section}
        first={i === 0}
        last={i === shown.length - 1}
      >
        {drawn}
      </Around>
    ) : (
      // La portada ya está a la vista al abrir
      <Appear key={section.id} on={page.motion && !preview && i > 0}>
        {drawn}
      </Appear>
    );
  const inside = (section: Section) => (
    <Inside {...{ section, page, stock, onAsk, onBuy, edit, send, country }} owner={owner.name} />
  );
  const menu = shown.filter((s) => s.menu);
  const social = NETWORKS.flatMap((n) => (page[n] ? [[n, page[n]] as const] : []));
  let band = 0;
  /** El fondo que se eligió. Sobre un color fuerte, lo de dentro toma la letra de ese color; una tarjeta conserva la suya. */
  const toneOf = (section: Section) => {
    const strong =
      '[&_.text-brand-ink]:text-inherit [&_.text-muted]:text-inherit [&_a]:text-inherit [&_.bg-surface]:text-ink';
    switch (section.tone) {
      case 'PLAIN':
        return '';
      case 'SOFT':
        return 'bg-soft';
      case 'TINT':
        return 'bg-brand-tint';
      case 'BRAND':
        return `bg-brand text-on-brand ${strong}`;
      case 'ACCENT':
        return `bg-accent text-on-accent ${strong}`;
      case 'DARK':
        return `bg-frame text-frame-ink ${strong}`;
      case 'OWN':
        return strong;
      default:
        return band++ % 2 === 1 ? 'bg-soft' : '';
    }
  };
  const goNotice = page.notice_to && go[page.notice_to];

  return (
    <div
      className="bg-surface text-ink @container"
      // Mientras se arma, un enlace no saca de la pantalla
      onClickCapture={
        edit &&
        ((e) => {
          if ((e.target as Element).closest('a')) {
            e.preventDefault();
            e.stopPropagation();
          }
        })
      }
    >
      {(edit ?? page.notice) && (
        <div className="bg-accent text-on-accent">
          <p className={`${wide} py-2 text-center font-semibold break-words`}>
            {edit ? (
              <Words
                label={l.notice}
                placeholder={l.addNotice}
                value={page.notice ?? ''}
                maxLength={160}
                onChange={(notice) => edit.onPage({ notice }, 'notice')}
              />
            ) : goNotice ? (
              <button type="button" onClick={goNotice} className="min-h-11 underline">
                {page.notice}
              </button>
            ) : (
              page.notice
            )}
          </p>
        </div>
      )}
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
        {shown.map((section, i) => {
          const full = hasContent(section, page, stock);
          if (section.kind === 'HERO')
            return part(
              section,
              i,
              <section
                key={section.id}
                id={anchor(section)}
                className="bg-hero text-hero-ink relative isolate overflow-hidden"
              >
                {section.look === 'SLIDES' && slides(section).length > 0 && (
                  <Slides photos={slides(section)} />
                )}
                {section.image && !beside(section) && slides(section).length === 0 && (
                  <>
                    <img
                      src={fileUrl(base, section.image)}
                      alt=""
                      className="absolute inset-0 -z-20 size-full object-cover"
                    />
                    <div className="bg-hero/80 absolute inset-0 -z-10" />
                  </>
                )}
                <div
                  className={
                    beside(section)
                      ? `${wide} grid items-center gap-8 py-8 @3xl:grid-cols-2`
                      : 'contents'
                  }
                >
                  <div
                    className={`${beside(section) ? '' : wide} grid content-center gap-4 ${HEROES[section.size]} ${centered(section) ? 'justify-items-center text-center' : ''}`}
                  >
                    <h1 className="max-w-[22ch] text-4xl font-bold text-balance break-words @3xl:text-5xl">
                      {titleOf(section, owner.name)}
                    </h1>
                    {(edit ?? section.text) && (
                      <div className="max-w-prose text-lg [&_a]:text-inherit">
                        {proseOf(section) ?? <RichText text={section.text ?? ''} />}
                      </div>
                    )}
                    {call(section, 'bg-accent text-on-accent mt-2')}
                    {section.look === 'SLIDES'
                      ? edit?.own && <SlidePhotos section={section} edit={edit} />
                      : photoOf(section)}
                  </div>
                  {beside(section) && section.image && (
                    <img
                      src={fileUrl(base, section.image)}
                      alt=""
                      className="max-h-110 w-full rounded-2xl object-cover"
                    />
                  )}
                </div>
              </section>,
            );
          return part(
            section,
            i,
            <section
              key={section.id}
              id={anchor(section)}
              className={toneOf(section)}
              style={ownGround(section)}
            >
              <div
                className={`${wide} grid gap-4 ${SIZES[section.size]} ${centered(section) ? 'justify-items-center text-center' : ''}`}
              >
                {(edit ?? section.title) && (
                  <h2 className="text-2xl font-bold break-words @3xl:text-3xl">
                    {titleOf(section, l.addTitle)}
                  </h2>
                )}
                {full || (edit && !FILLED.includes(section.kind)) ? (
                  <>
                    <div
                      className={
                        section.kind === 'VIDEO' && section.look !== 'WIDE'
                          ? `grid w-full items-center gap-6 @3xl:grid-cols-2 ${section.look === 'LEFT' ? '@3xl:[&>*:first-child]:order-2' : ''}`
                          : section.image && (edit ?? section.text) && section.look !== 'TOP'
                            ? `grid items-start gap-6 @3xl:grid-cols-2 ${section.look === 'LEFT' ? '@3xl:[&>*:first-child]:order-2' : ''}`
                            : section.look === 'TOP'
                              ? 'grid gap-4 [&>img]:order-first'
                              : 'contents'
                      }
                    >
                      {(edit ?? section.text) && (
                        <div className="max-w-prose min-w-0">
                          {proseOf(section) ?? <RichText text={section.text ?? ''} />}
                        </div>
                      )}
                      {section.image && (
                        <img
                          src={fileUrl(base, section.image)}
                          alt=""
                          loading="lazy"
                          className={`max-h-120 w-full rounded-2xl object-cover ${section.look === 'TOP' ? '' : 'max-w-3xl'}`}
                        />
                      )}
                      {section.kind === 'VIDEO' && inside(section)}
                    </div>
                    {photoOf(section)}
                    {section.kind !== 'VIDEO' && inside(section)}
                    {call(section, BUTTONS[section.tone] ?? 'bg-brand text-on-brand')}
                  </>
                ) : thumb ? (
                  <div className="grid w-full gap-4 @xl:grid-cols-3">
                    {[1, 2, 3].map((n) => (
                      <span key={n} className="bg-line h-40 rounded-2xl opacity-70" />
                    ))}
                  </div>
                ) : (
                  <p className="border-line text-muted rounded-xl border border-dashed p-4">
                    {section.kind === 'CAMPUSES'
                      ? t.noCampuses
                      : section.kind === 'MAP'
                        ? l.noAddress
                        : section.kind === 'PLANS'
                          ? l.noPlans
                          : section.kind === 'COURSES'
                            ? l.noOutside
                            : t.empty}
                  </p>
                )}
              </div>
            </section>,
          );
        })}
      </main>

      <footer className="bg-frame text-frame-ink">
        <div className={`${wide} grid gap-2 py-5`}>
          {edit ? (
            <p className="max-w-prose">
              <Words
                label={l.foot}
                placeholder={l.addFoot}
                value={page.foot ?? ''}
                maxLength={300}
                multiline
                onChange={(foot) => edit.onPage({ foot }, 'foot')}
              />
            </p>
          ) : (
            page.foot && <p className="max-w-prose break-words whitespace-pre-line">{page.foot}</p>
          )}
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
      {page.float && whatsapp && !thumb && (
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t.whatsapp}
          title={t.whatsapp}
          className={`bg-brand text-on-brand z-20 grid size-14 place-items-center rounded-full shadow-lg ${preview ? 'sticky bottom-4 ml-auto mr-4' : 'fixed right-4 bottom-4'}`}
        >
          <MessageCircle aria-hidden="true" className="size-7" />
        </a>
      )}
    </div>
  );
}

/** Las fotos que pasan en la portada, mientras se arma. */
function SlidePhotos({ section, edit }: { section: Section; edit: PageEdit }) {
  const base = useContext(TextFiles);
  const own = useItems(section, edit);
  return (
    <ul className="flex flex-wrap items-center gap-4">
      {section.items.map((item, i) => (
        <li key={i} className="relative grid justify-items-center gap-1">
          {own?.remove(i)}
          {item.image ? (
            <img
              src={fileUrl(base, item.image)}
              alt=""
              className="h-16 w-24 rounded-lg object-cover"
            />
          ) : (
            <span className="h-16 w-24 rounded-lg border-2 border-dashed" />
          )}
          {own?.photo(i)}
        </li>
      ))}
      <li>
        <button
          type="button"
          disabled={section.items.length >= 8}
          onClick={() => edit.onSection(section.id, { items: [...section.items, blankItem] })}
          className="flex min-h-11 items-center gap-2 rounded-full border-2 border-dashed px-4 font-semibold"
        >
          <Plus aria-hidden="true" className="size-5" /> {l.more.HERO}
        </button>
      </li>
    </ul>
  );
}
