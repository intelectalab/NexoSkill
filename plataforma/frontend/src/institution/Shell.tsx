import { Menu, UserRound, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { Bell } from '../notices/Bell';
import { hrefOf, navigate } from '../router';
import type { Institution, Me } from './api';
import { type MenuItem, menus } from './menus';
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
                className={`flex min-h-12 items-center gap-3 rounded-xl px-4 font-semibold no-underline ${
                  active
                    ? 'bg-white/12 text-white shadow-[inset_4px_0_var(--color-brand-side)]'
                    : 'text-side-muted hover:bg-white/8 hover:text-side-ink'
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
 * Menú a la izquierda en computadora; en el teléfono, detrás de un botón. El contenido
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
  const items = menus[me.role];

  useEffect(() => {
    if (open) drawer.current?.showModal();
    else drawer.current?.close();
  }, [open]);

  const brand = (
    <div className="grid gap-3 px-4 pb-4">
      {institution.logo && (
        <img
          src={institution.logo}
          alt=""
          className="max-h-16 max-w-40 justify-self-start rounded-lg bg-white object-contain p-1"
        />
      )}
      <p className="text-side-ink text-lg leading-tight font-bold break-words">
        {institution.name}
      </p>
    </div>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
      <a
        href="#contenido"
        className="bg-surface sr-only rounded-xl p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
      >
        {t.skip}
      </a>

      <aside className="bg-side sticky top-0 hidden h-dvh overflow-y-auto px-3 py-6 lg:block">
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
        className="bg-side m-0 h-dvh max-h-none w-[min(20rem,85vw)] px-3 py-4 backdrop:bg-black/60"
      >
        <div className="flex items-start justify-between gap-2">
          {brand}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t.close}
            className="text-side-ink grid size-12 shrink-0 place-items-center rounded-full hover:bg-white/10"
          >
            <X aria-hidden="true" />
          </button>
        </div>
        <Nav items={items} current={current} onGo={() => setOpen(false)} />
      </dialog>

      <div className="grid min-h-dvh grid-rows-[auto_1fr]">
        <header className="border-line bg-surface flex items-center justify-between gap-3 border-b px-4 py-2">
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
          <div className="flex min-w-0 items-center gap-1">
            <Bell />
            <button
              type="button"
              onClick={onAccount}
              className="hover:bg-soft flex min-h-12 items-center gap-2 rounded-full px-3 font-semibold"
            >
              <UserRound aria-hidden="true" className="size-5 shrink-0" />
              <span className="max-w-40 truncate">{me.first_name}</span>
              <span className="sr-only">{t.account}</span>
            </button>
          </div>
        </header>
        <main id="contenido" className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
