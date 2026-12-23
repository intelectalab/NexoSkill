import { CircleHelp, Menu, UserRound, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { Bell } from '../notices/Bell';
import { hrefOf, navigate, usePath } from '../router';
import { texts as support } from '../support/texts';
import { Link } from '../ui/Link';
import { NameTag } from '../ui/NameTag';
import type { Institution, Me } from './api';
import { type MenuItem, menuOf } from './menus';
import { texts } from './texts';

const t = texts.shell;

function Nav({ items, current, onGo }: { items: MenuItem[]; current: string; onGo: () => void }) {
  return (
    <nav aria-label={t.menu}>
      <ul className="grid gap-1">
        {items.map(({ path, label, icon: Icon }) => {
          const active = path === current;
          return (
            <li key={path}>
              <a
                href={hrefOf(path)}
                aria-current={active ? 'page' : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  navigate(path);
                  onGo();
                }}
                className={`flex min-h-12 items-center gap-3 px-4 font-semibold no-underline ${
                  active
                    ? 'bg-side-active text-side-active-ink rounded-l-xl flat:mr-4 flat:rounded-xl'
                    : 'text-side-muted hover:text-side-ink rounded-l-xl hover:bg-black/15 clean:hover:bg-soft flat:mr-4 flat:rounded-xl'
                }`}
              >
                <Icon aria-hidden="true" className="size-5 shrink-0" />
                {label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * El menú es el forro de la institución, y lo elegido, un separador que sale de la hoja.
 * A la izquierda en computadora; en el teléfono, detrás de un botón. El contenido
 * de cada opción lo pone quien usa Shell.
 */
export function Shell({
  institution,
  me,
  current,
  onAccount,
  children,
}: {
  institution: Institution;
  me: Me;
  current: string;
  onAccount: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const items = menuOf(me, institution.template);
  const path = usePath();

  useEffect(() => {
    if (open) drawer.current?.showModal();
    else drawer.current?.close();
  }, [open]);

  const brand = (
    <div className="flex-1 pr-3 pb-6">
      <NameTag title={institution.name} logo={institution.logo} own />
    </div>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_1fr]">
      <a
        href="#contenido"
        className="bg-surface sr-only rounded-xl p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
      >
        {t.skip}
      </a>

      <aside className="bg-side spine flat:shadow-none clean:border-line clean:border-r sticky top-0 hidden h-dvh overflow-y-auto py-5 pl-6 lg:block">
        {brand}
        <Nav items={items} current={current} onGo={() => undefined} />
      </aside>

      <dialog
        ref={drawer}
        aria-label={t.menu}
        onCancel={(event) => {
          event.preventDefault();
          setOpen(false);
        }}
        className="bg-side spine flat:shadow-none m-0 h-dvh max-h-none w-[min(20rem,85vw)] py-4 pl-6 backdrop:bg-black/60"
      >
        <div className="flex items-start justify-between gap-2">
          {brand}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t.close}
            className="text-side-ink grid mr-1 size-12 shrink-0 place-items-center rounded-full hover:bg-black/15"
          >
            <X aria-hidden="true" />
          </button>
        </div>
        <Nav items={items} current={current} onGo={() => setOpen(false)} />
      </dialog>

      <div className="grid min-h-dvh grid-rows-[auto_1fr]">
        <header className="flex items-center justify-between gap-3 px-4 py-2 sm:px-8">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label={t.open}
              aria-expanded={open}
              className="grid size-12 shrink-0 place-items-center rounded-full hover:bg-soft lg:hidden"
            >
              <Menu aria-hidden="true" />
            </button>
            <p className="truncate font-semibold lg:hidden">{institution.name}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Link
              to="/ayuda"
              aria-current={path.startsWith('/ayuda') ? 'page' : undefined}
              className="hover:bg-soft grid size-12 shrink-0 place-items-center rounded-full"
            >
              <CircleHelp aria-hidden="true" className="size-6" />
              <span className="sr-only">{support.help.title}</span>
            </Link>
            <Bell />
            <button
              type="button"
              onClick={onAccount}
              className="hover:bg-soft flex min-h-12 items-center gap-2 rounded-full px-3 font-semibold"
            >
              <UserRound aria-hidden="true" className="size-5 shrink-0" />
              <span className="hidden max-w-40 truncate sm:inline">{me.first_name}</span>
              <span className="sr-only">{t.account}</span>
            </button>
          </div>
        </header>
        <main id="contenido" className="mx-auto w-full max-w-5xl px-4 pt-4 pb-12 sm:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
