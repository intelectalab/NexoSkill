import type { ReactNode } from 'react';

import type { Scene } from '../questions/board/draft';
import { SceneView } from '../questions/board/SceneView';
import { Link } from '../ui/Link';
import { plain } from '../ui/plain';
import type { WorldLook } from './api';
import { colorOf } from './world';

/** Un curso en una lista: su cuaderno en chico, su nombre y, al final del renglón, cómo va. */
export function CourseRow({
  course: c,
  end,
  children,
}: {
  course: WorldLook & { id: string; title: string; summary: string | null; cover?: Scene | null };
  end: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li>
      <Link
        to={`/cursos/${c.id}`}
        className="group flex items-center gap-4 py-4 no-underline sm:gap-6"
      >
        {c.cover ? (
          <span aria-hidden="true" className="w-20 shrink-0 sm:w-32">
            <SceneView scene={c.cover} wide />
          </span>
        ) : (
          <span
            aria-hidden="true"
            className={`spine higher:h-12 higher:w-1.5 higher:rounded-none higher:shadow-none h-20 w-15 shrink-0 rounded-r-sm ${colorOf(c)}`}
          />
        )}
        <span className="grid min-w-0 flex-1 items-center gap-x-8 gap-y-2 sm:grid-cols-[1fr_auto]">
          <span className="grid min-w-0 gap-1">
            <span className="font-display text-2xl leading-tight font-bold break-words group-hover:underline">
              {c.title}
            </span>
            {c.summary && <span className="text-muted line-clamp-2">{plain(c.summary)}</span>}
            {children}
          </span>
          {end}
        </span>
      </Link>
    </li>
  );
}
