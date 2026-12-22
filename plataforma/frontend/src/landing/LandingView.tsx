import { Mail, Phone } from 'lucide-react';
import { type CSSProperties, useState } from 'react';

import { hrefOf } from '../router';
import { brandColors, brandVariables } from '../theme/brand';
import { levelNames } from '../theme/levelNames';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { NameTag } from '../ui/NameTag';
import type { Door, Landing } from './api';
import { findDoors } from './search';
import { texts } from './texts';

/** Con más que estas aparece el buscador, y al inicio solo se ven las primeras. */
const FEW = 8;

/** El tamaño depende del sitio que tenga y no de la pantalla: así también sirve de vista previa. */
export function LandingView({ landing }: { landing: Landing }) {
  const { title, subtitle, notice, features, contact_email: email, contact_phone: phone } = landing;
  return (
    <div
      className="bg-page text-ink @container min-h-full"
      style={brandVariables(landing.color) as CSSProperties}
    >
      {notice && (
        <p className="bg-brand text-on-brand px-4 py-3 text-center font-semibold text-balance">
          {notice}
        </p>
      )}
      <div className="paper-grid border-line border-b">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 pt-6 pb-14 @3xl:px-8 @4xl:gap-14">
          <p className="font-display text-brand-ink text-xl font-bold">{texts.brand}</p>
          <div className="grid gap-5">
            <h1 className="max-w-[16ch] text-4xl leading-[1.04] font-bold text-balance break-words @2xl:text-6xl @4xl:text-7xl">
              {title}
            </h1>
            {subtitle && <p className="text-muted max-w-[52ch] text-lg @2xl:text-xl">{subtitle}</p>}
          </div>
          <Doors doors={landing.institutions} />
        </div>
      </div>

      <div className="mx-auto grid max-w-6xl gap-14 px-5 pt-12 pb-6 @3xl:px-8">
        {landing.image !== null && (
          <img
            src={hrefOf(landing.image)}
            alt=""
            className="max-h-[32rem] w-full rounded-2xl object-cover"
          />
        )}

        {features.length > 0 && (
          <section className="grid gap-8">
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

        <footer className="border-line flex flex-wrap items-center justify-between gap-x-8 gap-y-2 border-t py-6">
          {(email ?? phone) && (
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

function Doors({ doors }: { doors: Door[] }) {
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const found = findDoors(doors, query);
  const shown = all || query.trim() !== '' ? found : found.slice(0, FEW);

  return (
    <section className="grid gap-4">
      <h2 className="text-2xl font-bold">{texts.enter}</h2>
      {doors.length > FEW && (
        <div className="max-w-md">
          <Field
            label={texts.search}
            type="search"
            value={query}
            maxLength={100}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      )}
      {doors.length === 0 && <p className="text-muted">{texts.empty}</p>}
      {doors.length > 0 && found.length === 0 && <p role="status">{texts.none}</p>}
      {shown.length > 0 && (
        <ul className="grid grid-cols-2 gap-4 @2xl:grid-cols-3 @2xl:gap-6 @4xl:grid-cols-4">
          {shown.map((door) => (
            <li key={door.url} className="grid">
              <Notebook key={door.logo} door={door} />
            </li>
          ))}
        </ul>
      )}
      {shown.length < found.length && (
        <Button look="plain" className="justify-self-start" onClick={() => setAll(true)}>
          {texts.all(found.length)}
        </Button>
      )}
      <p className="text-muted">{texts.missing}</p>
    </section>
  );
}

/** Cada institución es un cuaderno con su forro y su etiqueta. Al señalarlo, se levanta. */
function Notebook({ door }: { door: Door }) {
  const [failed, setFailed] = useState(false);
  return (
    <a
      href={door.url}
      className="spine flex min-h-52 flex-col justify-start rounded-l-md rounded-r-2xl pt-8 pr-3 pb-5 pl-6 no-underline transition-transform hover:-translate-y-1 @2xl:min-h-80 @2xl:pt-12 @2xl:pr-5 @2xl:pl-8"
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
