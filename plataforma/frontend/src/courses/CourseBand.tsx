import { ChevronDown } from 'lucide-react';
import { type ReactNode, useContext } from 'react';
import { createPortal } from 'react-dom';

import { BandSlot } from '../institution/band';
import { Link } from '../ui/Link';
import { Menu } from '../ui/Menu';
import { type ArtOf, CourseArt } from './CourseArt';
import { texts } from './texts';

/** La cabecera del curso, a todo el ancho: su portada detrás, cómo se llama, quién lo dicta y sus pestañas. */
export function CourseBand<Tab extends string>({
  title,
  back,
  art,
  lines,
  aside,
  tabs,
  tab,
  onTab,
}: {
  title: string;
  back: string;
  art: ArtOf;
  lines: string[];
  aside?: ReactNode;
  /** Las que van aparte están en «Más»; la abierta siempre se ve arriba. */
  tabs: { key: Tab; label: string; count?: number; aside?: boolean }[];
  tab: Tab;
  onTab: (tab: Tab) => void;
}) {
  const others = tabs.filter((one) => one.aside && one.key !== tab);
  const slot = useContext(BandSlot);
  const band = (
    <header className="bg-hero text-hero-ink relative isolate overflow-hidden">
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <CourseArt
          course={art}
          className={`absolute! top-1/2 right-0 -translate-y-1/2 ${art.cover ? 'w-full min-w-176' : 'w-3/5 min-w-120'}`}
        />
        <span className="from-hero via-hero/85 to-hero/70 absolute inset-0 bg-linear-to-r" />
      </div>
      <div className="mx-auto grid max-w-[120rem] grid-cols-[minmax(0,1fr)] gap-3 px-4 pt-3 lg:px-8">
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
        <div className="flex">
          <div
            role="tablist"
            aria-label={title}
            className="-ml-4 flex min-w-0 gap-0.5 overflow-x-auto overflow-y-hidden pl-4 [scrollbar-width:thin] lg:ml-0 lg:pl-0"
          >
            {tabs
              .filter((one) => !one.aside || one.key === tab)
              .map(({ key, label, count = 0 }) => (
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
          {others.length > 0 && (
            <Menu
              label={texts.editor.more}
              triggerClass="hover:bg-hero-ink/10 flex min-h-12 shrink-0 items-center gap-1 rounded-t-md px-2.5 font-medium"
              trigger={
                <>
                  {texts.editor.more} <ChevronDown aria-hidden="true" className="size-4" />
                </>
              }
              actions={others.map(({ key, label }) => ({ label, run: () => onTab(key) }))}
            />
          )}
        </div>
      </div>
    </header>
  );
  return slot ? createPortal(band, slot) : band;
}
