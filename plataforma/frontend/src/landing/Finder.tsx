import { type RefObject, useState } from 'react';

import { levelNames } from '../theme/levelNames';
import { Button } from '../ui/Button';
import { addressFor } from './address';
import type { Door } from './api';
import { DoorMark } from './DoorMark';
import { findDoors } from './search';
import { texts } from './texts';

const t = texts.finder;
/** Las demás se buscan. */
const SHOWN = 6;

/** Iniciar sesión: se elige la institución y cada una abre su propia entrada. */
export function Finder({
  doors,
  field,
}: {
  doors: Door[];
  field: RefObject<HTMLInputElement | null>;
}) {
  const [query, setQuery] = useState('');
  const found = findDoors(doors, query);
  const typed = query.trim() !== '';
  // La que no figura en la portada entra con su dirección
  const address = found.length === 0 ? addressFor(query) : null;
  const target = !typed ? null : found.length === 1 ? found[0]?.url : address;

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (target) location.assign(target);
      }}
    >
      <input
        ref={field}
        type="search"
        aria-label={t.label}
        aria-describedby="direccion"
        placeholder={t.placeholder}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={200}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="border-ink bg-surface placeholder:text-muted h-15 w-full scroll-mt-28 rounded-sm border-2 px-4 text-xl"
      />
      <p id="direccion" className="text-muted">
        {t.hint}
      </p>
      {found.length > 0 && (
        <ul className="border-muted/40 divide-muted/40 divide-y border-y">
          {found.slice(0, SHOWN).map((door) => (
            <li key={door.url}>
              <a
                href={door.url}
                className="group flex min-h-16 items-center gap-4 py-2 no-underline"
              >
                <DoorMark door={door} />
                <span className="grid flex-1 items-baseline gap-x-4 @2xl:grid-cols-[1fr_auto]">
                  <span className="text-lg font-bold break-words group-hover:underline">
                    {door.name}
                  </span>
                  <span className="text-muted">{levelNames[door.level]}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="empty:hidden">
        {found.length > SHOWN && t.more(found.length - SHOWN)}
        {found.length === 0 && (!typed ? texts.empty : address ? t.unlisted : t.none)}
      </p>
      {address && (
        <Button type="submit" className="justify-self-start">
          {t.open}
        </Button>
      )}
    </form>
  );
}
