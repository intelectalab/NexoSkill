import { type ReactNode, useContext } from 'react';
import { createPortal } from 'react-dom';

import { BandSlot } from '../institution/band';
import type { Scene } from '../questions/board/draft';
import { SceneView } from '../questions/board/SceneView';
import { Link } from '../ui/Link';

/** La cabecera del curso, a todo el ancho: su portada detrás, cómo se llama, quién lo dicta y sus pestañas. */
export function CourseBand<Tab extends string>({
  title,
  back,
  cover,
  lines,
  aside,
  tabs,
  tab,
  onTab,
}: {
  title: string;
  back: string;
  cover?: Scene | null | undefined;
  lines: string[];
  aside?: ReactNode;
  tabs: { key: Tab; label: string; count?: number }[];
  tab: Tab;
  onTab: (tab: Tab) => void;
}) {
  const slot = useContext(BandSlot);
  const band = (
    <header className="bg-hero text-hero-ink relative isolate overflow-hidden">
      {cover && (
        <div aria-hidden="true" inert className="absolute inset-0 -z-10">
          <div className="absolute top-1/2 right-0 w-full min-w-176 -translate-y-1/2 [&_*]:max-w-none">
            <SceneView scene={cover} wide mini />
          </div>
          <span className="from-hero via-hero/85 to-hero/70 absolute inset-0 bg-linear-to-r" />
        </div>
      )}
      <div className="mx-auto grid max-w-7xl gap-3 px-4 pt-3 lg:px-[5%]">
        <p className="flex items-center gap-2">
          <Link
            to="/cursos"
            className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
          >
            {back}
          </Link>
        </p>
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
          <div className="grid min-w-0 flex-1 basis-64 gap-0.5">
            <h1 className="text-3xl leading-tight font-bold break-words">{title}</h1>
            {lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          {aside}
        </div>
        <div
          role="tablist"
          aria-label={title}
          className="-mx-4 flex gap-0.5 overflow-x-auto overflow-y-hidden px-4 [scrollbar-width:thin] lg:mx-0 lg:px-0"
        >
          {tabs.map(({ key, label, count = 0 }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={(e) => {
                onTab(key);
                e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' });
              }}
              className={`flex min-h-12 shrink-0 items-center gap-2 rounded-t-md px-2.5 whitespace-nowrap focus-visible:-outline-offset-4 ${
                tab === key ? 'bg-page text-ink font-bold' : 'hover:bg-hero-ink/10 font-medium'
              }`}
            >
              {label}
              {count > 0 && (
                <span className="bg-accent text-on-accent rounded-full px-2 text-sm font-bold tabular-nums">
                  {count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
  return slot ? createPortal(band, slot) : band;
}
