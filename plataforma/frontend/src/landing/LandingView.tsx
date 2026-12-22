import { Mail, Phone } from 'lucide-react';
import { type CSSProperties, useState } from 'react';

import { hrefOf } from '../router';
import { brandColors, brandVariables } from '../theme/brand';
import { levelNames } from '../theme/levelNames';
import { NameTag } from '../ui/NameTag';
import type { Door, Landing } from './api';
import { Finder } from './Finder';
import { texts } from './texts';

/** Las demás se buscan. */
const FEW = 8;

const LINK =
  'rounded-button flex min-h-11 items-center px-4 font-semibold no-underline hover:bg-black/15';
/** Botones sobre el forro. */
const ON_SIDE = 'rounded-button min-h-12 px-6 font-semibold';

/** El tamaño depende del sitio que tenga y no de la pantalla: así también sirve de vista previa. */
export function LandingView({ landing }: { landing: Landing }) {
  const { title, subtitle, notice, features, contact_email: email, contact_phone: phone } = landing;
  const [finding, setFinding] = useState(false);
  const signIn = () => setFinding(true);
  const contact = email ?? phone;
  return (
    <div
      className="bg-page text-ink @container min-h-full"
      style={brandVariables(landing.color) as CSSProperties}
    >
      {notice && (
        <p className="bg-surface px-4 py-3 text-center font-semibold text-balance">{notice}</p>
      )}
      <header className="bg-side text-side-ink sticky top-0 z-10">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-5 py-3 @3xl:px-8">
          <p className="font-display mr-auto text-xl font-bold">{texts.brand}</p>
          <nav aria-label={texts.menu} className="hidden gap-2 @2xl:flex">
            {features.length > 0 && (
              <a href="#conoce" className={LINK}>
                {texts.more}
              </a>
            )}
            {contact && (
              <a href="#contacto" className={LINK}>
                {texts.contact}
              </a>
            )}
          </nav>
          <button type="button" onClick={signIn} className={`${ON_SIDE} bg-label text-label-ink`}>
            {texts.signIn}
          </button>
        </div>
      </header>

      <div className="bg-side text-side-ink">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 pt-8 pb-14 @3xl:px-8 @4xl:grid-cols-[3fr_2fr] @4xl:pt-12 @4xl:pb-20">
          <div className="grid gap-6">
            <h1 className="max-w-[16ch] text-4xl leading-[1.04] font-bold text-balance break-words @2xl:text-6xl">
              {title}
            </h1>
            {subtitle && <p className="max-w-[48ch] text-lg @2xl:text-xl">{subtitle}</p>}
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={signIn}
                className={`${ON_SIDE} bg-label text-label-ink`}
              >
                {texts.signIn}
              </button>
              {features.length > 0 && (
                <a
                  href="#conoce"
                  className={`${ON_SIDE} border-side-muted flex items-center border-2 no-underline`}
                >
                  {texts.more}
                </a>
              )}
            </div>
          </div>
          {landing.image === null ? (
            <Pile />
          ) : (
            <img
              src={hrefOf(landing.image)}
              alt=""
              className="aspect-[4/3] w-full rounded-2xl object-cover"
            />
          )}
        </div>
      </div>

      <div className="paper-grid border-line border-b">
        <div className="mx-auto max-w-6xl px-5 py-12 @3xl:px-8">
          <Doors doors={landing.institutions} onFind={signIn} />
        </div>
      </div>
      {finding && <Finder doors={landing.institutions} onClose={() => setFinding(false)} />}

      <div className="mx-auto grid max-w-6xl gap-14 px-5 pt-12 pb-6 @3xl:px-8">
        {features.length > 0 && (
          <section id="conoce" className="grid scroll-mt-24 gap-8">
            {landing.features_title && (
              <h2 className="text-3xl font-bold text-balance">{landing.features_title}</h2>
            )}
            <ul className="grid gap-x-10 gap-y-8 @2xl:grid-cols-2 @4xl:grid-cols-3">
              {features.map((feature, i) => (
                <li key={i} className="grid content-start gap-2">
                  <h3 className="text-xl font-bold break-words">{feature.title}</h3>
                  {feature.text && <p className="text-muted break-words">{feature.text}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <footer
          id="contacto"
          className="border-line flex flex-wrap items-center justify-between gap-x-8 gap-y-2 border-t py-6"
        >
          {contact && (
            <address className="flex flex-wrap gap-x-8 gap-y-2 not-italic">
              <span className="sr-only">{texts.contact}</span>
              {email && (
                <a
                  href={`mailto:${email}`}
                  className="flex min-h-11 items-center gap-2 break-all underline"
                >
                  <Mail aria-hidden="true" className="size-5 shrink-0" />
                  {email}
                </a>
              )}
              {phone && (
                <a
                  href={`tel:${phone.replace(/[^0-9+]/g, '')}`}
                  className="flex min-h-11 items-center gap-2 underline"
                >
                  <Phone aria-hidden="true" className="size-5 shrink-0" />
                  {phone}
                </a>
              )}
            </address>
          )}
          <a href="/admin" className="text-muted flex min-h-11 items-center underline">
            {texts.team}
          </a>
        </footer>
      </div>
    </div>
  );
}

/** Tres cuadernos forrados, uno sobre otro. Solo adornan. */
function Pile() {
  const looks = [
    'bg-world-4 -rotate-8 translate-x-0',
    'bg-world-3 rotate-2 translate-x-1/3',
    'bg-world-1 rotate-9 translate-x-[58%]',
  ];
  return (
    <div aria-hidden="true" className="relative hidden h-80 @4xl:block">
      {looks.map((look, i) => (
        <span
          key={look}
          className={`spine absolute inset-y-4 left-0 w-3/5 rounded-l-md rounded-r-2xl pt-8 pr-4 pl-7 ${look}`}
        >
          {i === looks.length - 1 && <NameTag title={texts.subject} />}
        </span>
      ))}
    </div>
  );
}

function Doors({ doors, onFind }: { doors: Door[]; onFind: () => void }) {
  return (
    <section className="grid gap-5">
      <h2 className="text-3xl font-bold">{texts.enter}</h2>
      {doors.length === 0 && <p className="text-muted">{texts.empty}</p>}
      {doors.length > 0 && (
        <ul className="grid grid-cols-2 gap-4 @2xl:grid-cols-3 @2xl:gap-6 @4xl:grid-cols-4">
          {doors.slice(0, FEW).map((door) => (
            <li key={door.url} className="grid">
              <Notebook key={door.logo} door={door} />
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={onFind}
        className="min-h-11 justify-self-start font-semibold underline"
      >
        {doors.length > FEW ? texts.all(doors.length) : texts.missing}
      </button>
    </section>
  );
}

/** Cada institución es un cuaderno con su forro y su etiqueta. Al señalarlo, se levanta. */
function Notebook({ door }: { door: Door }) {
  const [failed, setFailed] = useState(false);
  return (
    <a
      href={door.url}
      className="spine flex min-h-52 flex-col justify-start rounded-l-md rounded-r-2xl pt-8 pr-3 pb-5 pl-6 no-underline transition-transform hover:-translate-y-1 @2xl:min-h-72 @2xl:pt-10 @2xl:pr-5 @2xl:pl-8"
      style={{ backgroundColor: brandColors(door.brand_color).side }}
    >
      <NameTag
        title={door.name}
        detail={levelNames[door.level]}
        logo={failed ? null : door.logo}
        onLogoError={() => setFailed(true)}
      />
    </a>
  );
}
