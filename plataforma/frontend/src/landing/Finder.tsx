import { ChevronRight } from 'lucide-react';
import { useState } from 'react';

import { brandColors } from '../theme/brand';
import { levelNames } from '../theme/levelNames';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { addressFor } from './address';
import type { Door } from './api';
import { findDoors } from './search';
import { texts } from './texts';

const t = texts.finder;
const SHOWN = 6;

/** Iniciar sesión: se elige la institución y cada una abre su propia entrada. */
export function Finder({ doors, onClose }: { doors: Door[]; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const found = findDoors(doors, query);
  // La que no figura en la portada entra con su dirección
  const address = found.length === 0 ? addressFor(query) : null;
  const target = found.length === 1 ? found[0]?.url : address;

  return (
    <Dialog title={t.title} onClose={onClose}>
      <form
        className="grid gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (target) location.assign(target);
        }}
      >
        <Field
          label={t.label}
          hint={t.hint}
          type="search"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={200}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {found.length > 0 && (
          <ul className="border-line divide-line divide-y rounded-xl border">
            {found.slice(0, SHOWN).map((door) => (
              <li key={door.url}>
                <a
                  href={door.url}
                  className="hover:bg-soft flex min-h-14 items-center gap-3 px-3 py-2 no-underline"
                >
                  <span
                    aria-hidden="true"
                    className="spine h-10 w-8 shrink-0 rounded-l-sm rounded-r-md"
                    style={{ backgroundColor: brandColors(door.brand_color).side }}
                  />
                  <span className="grid flex-1">
                    <span className="font-semibold break-words">{door.name}</span>
                    <span className="text-muted text-sm">{levelNames[door.level]}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="text-muted size-5 shrink-0" />
                </a>
              </li>
            ))}
          </ul>
        )}
        <p
          role="status"
          className={found.length > SHOWN || !found.length ? 'text-muted' : 'sr-only'}
        >
          {found.length > SHOWN && t.more(found.length - SHOWN)}
          {found.length === 0 && query.trim() !== '' && (address ? t.unlisted : t.none)}
        </p>
        <div className="flex flex-wrap gap-3">
          {address && <Button type="submit">{t.open}</Button>}
          <Button look="plain" onClick={onClose}>
            {t.close}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
