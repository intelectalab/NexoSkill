import { ChevronRight, Mail, Phone } from 'lucide-react';
import { useState } from 'react';

import { hrefOf } from '../router';
import { levelNames } from '../theme/levelNames';
import type { Door, Landing } from './api';
import { DoorMark } from './DoorMark';
import { Finder } from './Finder';
import { BOOK_PATH } from '../support/texts';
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
    <div className="bg-page text-ink @container min-h-full">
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
        <div
          className={`mx-auto grid max-w-6xl items-center gap-10 px-5 pt-8 pb-14 @3xl:px-8 @4xl:pt-14 @4xl:pb-20 ${landing.image === null ? '' : '@4xl:grid-cols-[3fr_2fr]'}`}
        >
          <div className="grid gap-6">
            <h1 className="max-w-[22ch] text-4xl leading-[1.1] font-bold text-balance break-words @2xl:text-5xl">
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
          {landing.image !== null && (
            <img
              src={hrefOf(landing.image)}
              alt=""
              className="aspect-[4/3] w-full rounded-2xl object-cover"
            />
          )}
        </div>
      </div>

      <div className="border-line border-b">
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
          <div className="flex flex-wrap gap-x-8 gap-y-2">
            <a href={BOOK_PATH} className="text-muted flex min-h-11 items-center underline">
              {texts.book}
            </a>
            <a href="/admin" className="text-muted flex min-h-11 items-center underline">
              {texts.team}
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}

function Doors({ doors, onFind }: { doors: Door[]; onFind: () => void }) {
  return (
    <section className="grid gap-5">
      <h2 className="text-3xl font-bold">{texts.enter}</h2>
      {doors.length === 0 && <p className="text-muted">{texts.empty}</p>}
      {doors.length > 0 && (
        <ul className="grid gap-3 @2xl:grid-cols-2 @4xl:grid-cols-3">
          {doors.slice(0, FEW).map((door) => (
            <li key={door.url} className="grid">
              <DoorCard door={door} />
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

/** Cada institución, con su logo. Sus colores se ven al entrar: aquí todas pesan lo mismo. */
function DoorCard({ door }: { door: Door }) {
  return (
    <a
      href={door.url}
      className="border-line bg-surface hover:border-brand-ink flex h-full min-h-24 items-center gap-4 rounded-2xl border p-4 no-underline"
    >
      <DoorMark door={door} />
      <span className="grid min-w-0 flex-1">
        <span className="font-semibold break-words">{door.name}</span>
        <span className="text-muted text-sm">{levelNames[door.level]}</span>
      </span>
      <ChevronRight aria-hidden="true" className="text-muted size-5 shrink-0" />
    </a>
  );
}
