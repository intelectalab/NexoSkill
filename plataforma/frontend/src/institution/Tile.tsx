import { ChevronRight, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Link } from '../ui/Link';

/** Un renglón que lleva a otra pantalla, con lo que hay en ella. */
export function Tile({
  icon: Icon,
  title,
  detail,
  path,
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
  path: string;
}) {
  return (
    <li>
      <Link
        to={path}
        className="hover:bg-soft flex min-h-16 items-center gap-4 px-5 py-3 no-underline"
      >
        <Icon aria-hidden="true" className="text-brand-ink size-6 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block text-lg leading-snug font-bold">{title}</span>
          <span className="text-muted block">{detail}</span>
        </span>
        <ChevronRight aria-hidden="true" className="text-muted size-5 shrink-0" />
      </Link>
    </li>
  );
}

export function Tiles({ children }: { children: ReactNode }) {
  return (
    <ul className="border-line bg-surface divide-line content-start divide-y overflow-hidden rounded-2xl border-2">
      {children}
    </ul>
  );
}
