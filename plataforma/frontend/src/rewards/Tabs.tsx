import type { ReactNode } from 'react';

import { Link } from '../ui/Link';
import { texts } from './texts';

export type Tab = 'challenges' | 'badges';
const paths: Record<Tab, string> = { challenges: '/retos', badges: '/retos/insignias' };

/** El título y las dos partes, iguales para el alumno y para quien las crea. */
export function Tabs({ tab, children }: { tab: Tab; children?: ReactNode }) {
  return (
    <header className="grid gap-4">
      <h1 className="text-4xl font-bold">{texts.title}</h1>
      {children}
      <nav aria-label={texts.title} className="border-line flex gap-2 border-b">
        {(Object.keys(paths) as Tab[]).map((name) => (
          <Link
            key={name}
            to={paths[name]}
            aria-current={name === tab ? 'page' : undefined}
            className="aria-[current=page]:border-brand-ink aria-[current=page]:text-ink text-muted hover:text-ink -mb-px flex min-h-12 items-center border-b-4 border-transparent px-4 text-lg font-bold no-underline"
          >
            {texts.tabs[name]}
          </Link>
        ))}
      </nav>
    </header>
  );
}
