import { ArrowRight, Mail, Phone } from 'lucide-react';
import { type CSSProperties, useState } from 'react';

import { draw, type Scene } from '../questions/board/draft';
import { SceneView } from '../questions/board/SceneView';
import { hrefOf } from '../router';
import { brandColors, brandVariables } from '../theme/brand';
import { levelNames } from '../theme/levelNames';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import type { Door, Landing } from './api';
import { findDoors } from './search';
import { texts } from './texts';

/** Con más que estas aparece el buscador, y al inicio solo se ven las primeras. */
const FEW = 6;

/** Mientras el administrador no suba una imagen. */
const scene: Scene = {
  background: 'meadow',
  image: null,
  elements: [
    draw('sun', 84, 17, 17),
    draw('tree', 15, 58, 25),
    draw('house', 77, 60, 29),
    draw('backpack', 34, 78, 20),
    draw('book', 56, 82, 20),
  ],
};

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
      <div className="mx-auto grid max-w-6xl gap-14 px-5 py-6 @3xl:px-8">
        <p className="text-brand-ink text-xl font-bold">{texts.brand}</p>

        <section className="grid items-start gap-10 @4xl:grid-cols-[1.1fr_1fr] @4xl:gap-14">
          <div className="grid gap-8">
            <div className="grid gap-4">
              <h1 className="text-4xl leading-[1.05] font-bold text-balance break-words @3xl:text-6xl">
                {title}
              </h1>
              {subtitle && <p className="text-muted max-w-[46ch] text-lg">{subtitle}</p>}
            </div>
            <Doors doors={landing.institutions} />
          </div>
          {landing.image === null ? (
            <div aria-hidden="true" className="overflow-hidden rounded-2xl">
              <SceneView scene={scene} />
            </div>
          ) : (
            <img
              src={hrefOf(landing.image)}
              alt=""
              className="max-h-[36rem] w-full rounded-2xl object-cover"
            />
          )}
        </section>

        {features.length > 0 && (
          <section className="border-line grid gap-8 border-t pt-10">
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
        <Field
          label={texts.search}
          type="search"
          value={query}
          maxLength={100}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {doors.length === 0 && <p className="text-muted">{texts.empty}</p>}
      {doors.length > 0 && found.length === 0 && <p role="status">{texts.none}</p>}
      {shown.length > 0 && (
        <ul className="grid gap-3">
          {shown.map((door) => (
            <li key={door.url}>
              <a
                href={door.url}
                className="group border-line bg-surface hover:border-brand-ink flex items-center gap-4 rounded-2xl border-2 p-3 pr-5"
              >
                <Badge key={door.logo} door={door} />
                <span className="min-w-0 flex-1">
                  <span className="block text-xl font-bold break-words">{door.name}</span>
                  <span className="text-muted">{levelNames[door.level]}</span>
                </span>
                <ArrowRight
                  aria-hidden="true"
                  className="text-brand-ink size-6 shrink-0 transition-transform group-hover:translate-x-1 motion-reduce:transition-none"
                />
              </a>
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

/** Su logo o, si no tiene, su inicial sobre su color. */
function Badge({ door }: { door: Door }) {
  const [failed, setFailed] = useState(false);
  if (door.logo !== null && !failed)
    return (
      <img
        src={door.logo}
        alt=""
        onError={() => setFailed(true)}
        className="size-14 shrink-0 rounded-xl bg-white object-contain p-1"
      />
    );
  const { fill, onFill } = brandColors(door.brand_color).light;
  return (
    <span
      aria-hidden="true"
      className="grid size-14 shrink-0 place-items-center rounded-xl text-2xl font-bold"
      style={{ background: fill, color: onFill }}
    >
      {door.name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
