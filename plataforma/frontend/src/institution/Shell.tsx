import { ChevronsLeft, ChevronsRight, CircleHelp, Menu, Plus, Search, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { grading } from '../grades/api';
import { Bell } from '../notices/Bell';
import { allows } from '../permissions';
import { usePath } from '../router';
import { texts as support } from '../support/texts';
import { Link } from '../ui/Link';
import { useLoad } from '../ui/useLoad';
import type { Institution, Me } from './api';
import { Create } from './Create';
import { type MenuItem, menuOf } from './menus';
import { Finder } from './Finder';
import { texts } from './texts';

const t = texts.shell;
const SMALL = 'nexo.menu';

/** Las iniciales de alguien o de una institución. */
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');

function Nav({
  items,
  current,
  waiting,
  small = false,
  onGo,
}: {
  items: MenuItem[];
  current: string;
  /** Lo que espera nota: el único número del menú, porque pide algo. */
  waiting: number;
  small?: boolean;
  onGo?: () => void;
}) {
  return (
    <nav aria-label={t.menu} onClick={onGo} className="grid content-start gap-0.5 px-2.5">
      <ul className="grid gap-0.5">
        {items.map(({ path, label, icon: Icon }) => {
          const active = path === current;
          const count = path === '/por-calificar' ? waiting : 0;
          return (
            <li key={path}>
              <Link
                to={path}
                title={small ? label : undefined}
                aria-current={active ? 'page' : undefined}
                className={`text-frame-ink flex min-h-11 items-center gap-3 rounded-lg px-2.5 leading-tight no-underline lg:min-h-9.5 ${
                  active
                    ? 'bg-frame-active font-semibold shadow-[inset_3px_0_0_var(--color-accent)]'
                    : 'hover:bg-frame-active font-medium'
                } ${small ? 'relative justify-center' : ''}`}
              >
                <Icon aria-hidden="true" className="size-5.5 shrink-0" strokeWidth={1.8} />
                <span className={small ? 'sr-only' : 'flex-1 break-words'}>{label}</span>
                {count > 0 && (
                  <span
                    className={`bg-accent text-on-accent rounded-full px-1.5 text-[13px] font-bold tabular-nums ${small ? 'absolute top-0 right-0' : ''}`}
                  >
                    <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
                    <span className="sr-only">{t.pending(count)}</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Brand({ institution, small = false }: { institution: Institution; small?: boolean }) {
  return (
    <span
      className={`text-frame-ink flex min-w-0 flex-1 items-center gap-2.5 px-4.5 pt-4 pb-2 text-xl leading-tight font-semibold ${small ? 'justify-center px-2' : ''}`}
    >
      {institution.logo ? (
        <img
          src={institution.logo}
          alt=""
          className="bg-label size-9 shrink-0 rounded-md object-contain p-0.5"
        />
      ) : (
        <span
          aria-hidden="true"
          className="bg-accent text-on-accent grid size-9 shrink-0 place-items-center rounded-md text-base"
        >
          {initials(institution.name)}
        </span>
      )}
      <span className={small ? 'sr-only' : 'break-words'}>{institution.name}</span>
    </span>
  );
}

/**
 * El marco de quien ya entró: el menú a la izquierda, y arriba el buscador, «Crear», la ayuda, los avisos y la cuenta.
 * En el teléfono el menú sube desde abajo. El contenido de cada opción lo pone quien usa Shell.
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
  const [dialog, setDialog] = useState<'find' | 'create' | null>(null);
  const [small, setSmall] = useState(() => localStorage.getItem(SMALL) === '1');
  const drawer = useRef<HTMLDialogElement>(null);
  const items = menuOf(me, institution.template);
  const path = usePath();
  const staff = me.role === 'TEACHER' || me.role === 'COORDINATOR';
  const grades = me.role === 'TEACHER' && allows(me.permissions, 'grades.change');
  // Se cuenta de nuevo al cambiar de pantalla: al volver de calificar, el número ya bajó
  const [queue] = useLoad(
    (signal) => (grades ? grading.queue(signal) : Promise.resolve([])),
    grades ? path : '',
  );
  const waiting = queue?.length ?? 0;

  useEffect(() => {
    if (open) drawer.current?.showModal();
    else drawer.current?.close();
  }, [open]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      // Con otra ventana abierta, el atajo no pone una encima
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      setDialog('find');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const shrink = () => {
    localStorage.setItem(SMALL, small ? '0' : '1');
    setSmall(!small);
  };

  return (
    <div
      className={`min-h-dvh lg:grid ${small ? 'lg:grid-cols-[4rem_1fr]' : 'lg:grid-cols-[15.75rem_1fr]'}`}
    >
      <a
        href="#contenido"
        className="bg-surface sr-only rounded-xl p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
      >
        {t.skip}
      </a>

      <aside className="bg-frame clean:border-line clean:border-r sticky top-0 hidden h-dvh grid-rows-[auto_1fr_auto] lg:grid">
        <Brand institution={institution} small={small} />
        <div className="overflow-y-auto py-1">
          <Nav items={items} current={current} waiting={waiting} small={small} />
        </div>
        <button
          type="button"
          onClick={shrink}
          aria-label={small ? t.grow : t.shrinkLabel}
          className="text-frame-muted border-frame-active hover:bg-frame-active flex min-h-11.5 items-center justify-center gap-1.5 border-t"
        >
          {small ? (
            <ChevronsRight aria-hidden="true" className="size-5" />
          ) : (
            <>
              <ChevronsLeft aria-hidden="true" className="size-4" /> {t.shrink}
            </>
          )}
        </button>
      </aside>

      <dialog
        ref={drawer}
        aria-label={t.menu}
        onCancel={(event) => {
          event.preventDefault();
          setOpen(false);
        }}
        className="bg-frame m-0 mt-auto max-h-[88dvh] w-full max-w-none overflow-y-auto rounded-t-2xl pb-4 backdrop:bg-black/60"
      >
        <div className="flex items-start justify-between gap-2">
          <Brand institution={institution} />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t.close}
            className="text-frame-ink hover:bg-frame-active mt-2 mr-2 grid size-12 shrink-0 place-items-center rounded-full"
          >
            <X aria-hidden="true" />
          </button>
        </div>
        <Nav items={items} current={current} waiting={waiting} onGo={() => setOpen(false)} />
        <Link
          to="/ayuda"
          onClickCapture={() => setOpen(false)}
          className="text-frame-ink hover:bg-frame-active mx-2.5 mt-0.5 flex min-h-11 items-center gap-3 rounded-lg px-2.5 no-underline"
        >
          <CircleHelp aria-hidden="true" className="size-5.5 shrink-0" strokeWidth={1.8} />
          {support.help.title}
        </Link>
      </dialog>

      <div className="grid min-h-dvh grid-rows-[auto_1fr]">
        <header className="border-line bg-page sticky top-0 z-20 flex min-h-15 items-center gap-1 border-b px-3 py-2 sm:gap-2.5 lg:px-7">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={t.open}
            aria-expanded={open}
            className="hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full lg:hidden"
          >
            <Menu aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setDialog('find')}
            aria-keyshortcuts="Control+K"
            className="text-muted hover:bg-soft sm:border-line sm:bg-surface flex size-11 shrink-0 items-center justify-center gap-2.5 rounded-full sm:w-auto sm:flex-1 sm:justify-start sm:border-2 sm:px-3.5 sm:max-w-[27rem]"
          >
            <Search aria-hidden="true" className="max-sm:text-ink size-5 shrink-0" />
            <span className="flex-1 truncate text-left max-sm:sr-only">{t.search}</span>
            <kbd className="font-sans border-line rounded-md border px-1.5 text-[13px] max-lg:hidden">
              Ctrl K
            </kbd>
          </button>
          <span className="flex-1" />
          {staff && (
            <button
              type="button"
              onClick={() => setDialog('create')}
              className="bg-accent text-on-accent rounded-button flex min-h-11 shrink-0 items-center gap-1 px-3 text-[15px] font-semibold hover:brightness-95 lg:min-h-9"
            >
              <Plus aria-hidden="true" className="size-5 sm:size-4" />
              <span className="max-sm:sr-only">{t.create}</span>
            </button>
          )}
          <Link
            to="/ayuda"
            aria-current={path.startsWith('/ayuda') ? 'page' : undefined}
            className="hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full max-sm:hidden"
          >
            <CircleHelp aria-hidden="true" className="size-6" strokeWidth={1.8} />
            <span className="sr-only">{support.help.title}</span>
          </Link>
          <Bell />
          <button
            type="button"
            onClick={onAccount}
            title={me.first_name}
            className="grid size-11 shrink-0 place-items-center"
          >
            <span
              aria-hidden="true"
              className="bg-spark text-label-ink rounded-xl grid size-9 place-items-center text-sm font-bold"
            >
              {initials(`${me.first_name} ${me.last_name}`)}
            </span>
            <span className="sr-only">{t.account}</span>
          </button>
        </header>
        <main id="contenido" className="mx-auto w-full max-w-7xl px-4 pt-7 pb-16 lg:px-[5%]">
          {children}
        </main>
      </div>
      {dialog === 'find' && (
        <Finder me={me} template={institution.template} onClose={() => setDialog(null)} />
      )}
      {dialog === 'create' && (
        <Create me={me} template={institution.template} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}
