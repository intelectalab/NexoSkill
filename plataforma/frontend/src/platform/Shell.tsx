import { ChevronDown, Menu, Plus, Search, X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

import { useFinderKey } from '../ui/FinderBox';
import { Link } from '../ui/Link';
import { Head, ScreenIcon } from '../ui/PageTitle';
import { type Admin, api } from './api';
import { type Group, groups, type Page, pagesOf } from './menu';
import { teamCreates } from './create';
import { finderTexts } from './finderTexts';
import { TeamCreate, TeamFinder } from './TeamFinder';
import { texts } from './texts';

const ROW =
  'flex min-h-11 w-full items-center gap-3 rounded-lg px-2.5 text-left leading-tight lg:min-h-9.5';

function Entry({ page: { path, name, icon: Icon }, current }: { page: Page; current: string }) {
  const on = path === current;
  return (
    <li>
      <Link
        to={path}
        aria-current={on ? 'page' : undefined}
        className={`no-underline ${ROW} ${on ? 'nav-on font-semibold' : 'text-frame-ink hover:bg-frame-active font-medium'}`}
      >
        <Icon aria-hidden="true" className="size-5.5 shrink-0" strokeWidth={1.8} />
        <span className="min-w-0 flex-1 break-words">{name}</span>
      </Link>
    </li>
  );
}

/** Las pantallas por grupos, y solo uno abierto a la vez. */
function Nav({ pages, current, onGo }: { pages: Page[]; current: string; onGo?: () => void }) {
  const here = pages.find((p) => p.path === current)?.group ?? null;
  const [opened, setOpened] = useState<{ at: string; group: Group | null }>({
    at: current,
    group: here,
  });
  const open = opened.at === current ? opened.group : here;
  const id = useId();
  return (
    <nav aria-label={texts.menu} className="px-2.5">
      <ul className="grid gap-0.5" onClick={(e) => (e.target as Element).closest('a') && onGo?.()}>
        {[...new Set(pages.map((p) => p.group))].map((group) => {
          const mine = pages.filter((p) => p.group === group);
          const list = mine.map((p) => <Entry key={p.path} page={p} current={current} />);
          if (group === undefined) return list;
          const [name, Icon] = groups[group];
          const on = open === group;
          return (
            <li key={group}>
              <button
                type="button"
                aria-expanded={on}
                aria-controls={`${id}-${group}`}
                onClick={() => setOpened({ at: current, group: on ? null : group })}
                className={`text-frame-ink hover:bg-frame-active font-medium ${ROW}`}
              >
                <Icon aria-hidden="true" className="size-5.5 shrink-0" strokeWidth={1.8} />
                <span className="min-w-0 flex-1 break-words">{name}</span>
                <ChevronDown
                  aria-hidden="true"
                  className={`size-4 shrink-0 transition-transform motion-reduce:transition-none ${on ? 'rotate-180' : ''}`}
                />
              </button>
              <ul id={`${id}-${group}`} hidden={!on} className="mt-0.5 grid gap-0.5 pl-3.5">
                {list}
              </ul>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** El marco del equipo de NexoSkill: el menú a la izquierda y, en el teléfono, desde abajo. */
export function Shell({
  admin,
  current,
  onLeave,
  children,
}: {
  admin: Admin;
  current: string;
  onLeave: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const [dialog, setDialog] = useState<'find' | 'create' | null>(null);
  const pages = pagesOf(admin);
  useFinderKey(() => setDialog('find'));
  useEffect(() => {
    if (open) drawer.current?.showModal();
    else drawer.current?.close();
  }, [open]);
  const brand = (
    <p className="text-frame-ink font-display px-4.5 pt-4 pb-3 text-xl font-bold">{texts.brand}</p>
  );
  const here = pages.find((p) => p.path === current);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15.75rem_minmax(0,1fr)]">
      <a
        href="#contenido"
        className="bg-surface sr-only rounded-xl p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
      >
        {texts.skip}
      </a>
      <aside className="bg-frame sticky top-0 hidden h-dvh grid-rows-[auto_1fr] lg:grid">
        {brand}
        <div className="overflow-y-auto py-1">
          <Nav pages={pages} current={current} />
        </div>
      </aside>
      <dialog
        ref={drawer}
        aria-label={texts.menu}
        onCancel={(event) => {
          event.preventDefault();
          setOpen(false);
        }}
        className="bg-frame m-0 mt-auto max-h-[88dvh] w-full max-w-none overflow-y-auto rounded-t-2xl pb-4 backdrop:bg-black/60"
      >
        <div className="flex items-start justify-between gap-2">
          {brand}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={texts.closeMenu}
            className="text-frame-ink hover:bg-frame-active mt-2 mr-2 grid size-12 shrink-0 place-items-center rounded-full"
          >
            <X aria-hidden="true" />
          </button>
        </div>
        {open && <Nav pages={pages} current={current} onGo={() => setOpen(false)} />}
      </dialog>
      <div className="min-w-0">
        <header className="border-line bg-surface sticky top-0 z-20 flex min-h-15 items-center gap-2 border-b px-3 py-2 lg:px-7 print:hidden">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={texts.openMenu}
            aria-expanded={open}
            className="hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full lg:hidden"
          >
            <Menu aria-hidden="true" />
          </button>
          {here && (
            <p className="min-w-0 shrink truncate max-lg:hidden">
              {here.group && <span className="text-muted">{groups[here.group][0]} / </span>}
              <span className="font-semibold">{here.name}</span>
            </p>
          )}
          <span className="flex-1 max-lg:hidden" />
          <button
            type="button"
            onClick={() => setDialog('find')}
            aria-keyshortcuts="Control+K"
            className="text-muted hover:bg-soft sm:border-line sm:bg-surface flex size-11 shrink-0 items-center justify-center gap-2.5 rounded-full sm:w-auto sm:max-w-[27rem] sm:flex-1 sm:justify-start sm:border-2 sm:px-3.5 lg:max-w-64 lg:min-w-44"
          >
            <Search aria-hidden="true" className="max-sm:text-ink size-5 shrink-0" />
            <span className="flex-1 truncate text-left max-sm:sr-only">{finderTexts.search}</span>
            <kbd className="border-line rounded-md border px-1.5 font-sans text-[0.8125rem] max-2xl:hidden">
              Ctrl K
            </kbd>
          </button>
          <span className="flex-1 lg:hidden" />
          {teamCreates(admin).length > 0 && (
            <button
              type="button"
              onClick={() => setDialog('create')}
              className="bg-accent text-on-accent rounded-button flex min-h-11 shrink-0 items-center gap-1 px-3 text-[0.9375rem] font-semibold hover:brightness-95 lg:min-h-9"
            >
              <Plus aria-hidden="true" className="size-5 sm:size-4" />
              <span className="max-sm:sr-only">{finderTexts.create}</span>
            </button>
          )}
          <span className="text-muted min-w-0 truncate max-sm:hidden">{admin.name}</span>
          <button
            type="button"
            className="rounded-button hover:bg-soft min-h-11 shrink-0 px-4 font-semibold underline"
            onClick={() => void api.logout().then(onLeave, onLeave)}
          >
            {texts.list.logout}
          </button>
        </header>
        <div id="contenido">
          <ScreenIcon value={here ? <here.icon /> : null}>
            <Head>{children}</Head>
          </ScreenIcon>
        </div>
      </div>
      {dialog === 'find' && <TeamFinder admin={admin} onClose={() => setDialog(null)} />}
      {dialog === 'create' && <TeamCreate admin={admin} onClose={() => setDialog(null)} />}
    </div>
  );
}
