import {
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  CircleHelp,
  CircleUserRound,
  LogOut,
  Menu as MenuIcon,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

import { grading } from '../grades/api';
import { Bell } from '../notices/Bell';
import { isTab } from '../courses/tabs';
import { EntryNotice } from '../notices/EntryNotice';
import { placeOf } from '../notices/popups/place';
import { Popups } from '../notices/popups/Popups';
import { navigate, usePath } from '../router';
import { sales } from '../sales/api';
import { institutionBook, institutionDesk } from '../support/api';
import { texts as support } from '../support/texts';
import type { Level } from '../theme/level';
import { initials } from '../ui/initials';
import { Link } from '../ui/Link';
import { Menu } from '../ui/Menu';
import { learnerTools, staffTools, TextToolsContext } from '../ui/text/upload';
import { useSay } from '../template';
import { useLoad } from '../ui/useLoad';
import type { Institution, Me, Role } from './api';
import { BandSlot } from './band';
import { Create } from './Create';
import { useFinderKey } from '../ui/FinderBox';
import { Finder } from './Finder';
import { guideFor } from './guides';
import { HowToButton } from './HowTo';
import { type Group, groupIcons, groupName, type MenuItem, menuOf, screensOf } from './menus';
import { ACCOUNT_PATH, isAccount } from './paths';
import { texts } from './texts';
import { otherRole, RoleSwitch } from './TwoRoles';
import { Head, ScreenIcon, ScreenName } from '../ui/PageTitle';

const t = texts.shell;
const SMALL = 'nexo.menu';

const TOP =
  'flex min-h-11 w-full items-center gap-3 rounded-lg px-2.5 text-left leading-tight lg:min-h-9.5';

/** Cuánto espera en una pantalla. Los únicos números del menú: piden algo. */
type Waiting = Record<string, number>;

function Count({ n, small }: { n: number; small: boolean }) {
  if (n === 0) return null;
  return (
    <span
      className={`bg-accent text-on-accent rounded-full px-1.5 text-[0.8125rem] font-bold tabular-nums ${small ? 'absolute top-0 right-0' : ''}`}
    >
      <span aria-hidden="true">{n > 99 ? '99+' : n}</span>
      <span className="sr-only">{t.pending(n)}</span>
    </span>
  );
}

function Entry({
  item: { path, label, icon: Icon },
  current,
  n,
  small,
  inside = false,
  className,
}: {
  item: MenuItem;
  current: string;
  n: number;
  small: boolean;
  /** Dentro de un grupo abierto: basta la sangría, sin su dibujo. */
  inside?: boolean;
  className?: string | undefined;
}) {
  const active = path === current;
  return (
    <li className={className}>
      <Link
        to={path}
        title={label}
        aria-current={active ? 'page' : undefined}
        className={`no-underline ${TOP} ${
          active ? 'nav-on font-[600]' : 'text-frame-ink hover:bg-frame-active font-medium'
        } ${small ? 'relative justify-center' : ''}`}
      >
        {!inside && <Icon aria-hidden="true" className="size-5.5 shrink-0" strokeWidth={1.8} />}
        <span className={small ? 'sr-only' : 'min-w-0 flex-1 truncate'}>{label}</span>
        <Count n={n} small={small} />
      </Link>
    </li>
  );
}

/** La administración ve sus pantallas por grupos, y solo uno abierto a la vez. Los demás, una lista corta. */
function Nav({
  items,
  level,
  current,
  waiting,
  small = false,
  onGo,
}: {
  items: MenuItem[];
  level: Level;
  current: string;
  waiting: Waiting;
  small?: boolean;
  onGo?: () => void;
}) {
  const here = items.find((item) => item.path === current)?.group ?? null;
  const [opened, setOpened] = useState<{ at: string; group: Group | null }>({
    at: current,
    group: here,
  });
  // Al ir a otra pantalla se abre su grupo, aunque se llegue por el buscador
  const open = opened.at === current ? opened.group : here;
  const id = useId();
  const groups = [...new Set(items.map((item) => item.group))];
  // Dónde acaba lo suelto y empieza el primer grupo; entre grupos, algo más de aire que dentro de uno
  const first = groups.find((group) => group !== undefined);
  const apart = (group: Group | undefined) =>
    group === undefined || !groups.includes(undefined)
      ? undefined
      : group === first
        ? 'border-frame-active mt-2 border-t pt-3'
        : small
          ? undefined
          : 'mt-1.5';
  const list = (of: MenuItem[], inside = false) =>
    of.map((item, i) => (
      <Entry
        key={item.path}
        item={item}
        current={current}
        n={waiting[item.path] ?? 0}
        small={small}
        inside={inside}
        className={i === 0 && !inside ? apart(item.group) : undefined}
      />
    ));
  return (
    <nav aria-label={t.menu} className="px-2.5">
      <ul className="grid gap-1" onClick={(e) => (e.target as Element).closest('a') && onGo?.()}>
        {groups.map((group) => {
          const mine = items.filter((item) => item.group === group);
          // Un grupo de una sola pantalla no se abre: es ella
          if (group === undefined || small || mine.length === 1) return list(mine);
          const Icon = groupIcons[group];
          const on = open === group;
          const n = mine.reduce((sum, item) => sum + (waiting[item.path] ?? 0), 0);
          return (
            <li key={group} className={apart(group)}>
              <button
                type="button"
                title={groupName(group, level)}
                aria-expanded={on}
                aria-controls={`${id}-${group}`}
                onClick={() => setOpened({ at: current, group: on ? null : group })}
                className={`text-frame-ink hover:bg-frame-active font-medium ${TOP}`}
              >
                <Icon aria-hidden="true" className="size-5.5 shrink-0" strokeWidth={1.8} />
                <span className="min-w-0 flex-1 truncate">{groupName(group, level)}</span>
                {!on && <Count n={n} small={false} />}
                <ChevronDown
                  aria-hidden="true"
                  className={`size-4 shrink-0 transition-transform motion-reduce:transition-none ${on ? 'rotate-180' : ''}`}
                />
              </button>
              <ul id={`${id}-${group}`} hidden={!on} className="mt-1 grid gap-1 pl-8.5">
                {list(mine, true)}
              </ul>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Lo que espera a esa persona, para el menú. Se cuenta de nuevo al cambiar de pantalla: al volver de calificar, el número ya bajó. */
function useWaiting(me: Me, items: MenuItem[]): Waiting {
  const path = usePath();
  const shows = (screen: string) => items.some((item) => item.path === screen);
  const [found] = useLoad(async (signal) => {
    const count = (screen: string, load: () => Promise<number>) =>
      shows(screen) ? load().catch(() => 0) : 0;
    const [grades, tickets, complaints, payments, dues] = await Promise.all([
      me.role === 'TEACHER'
        ? count('/por-calificar', () => grading.queue(signal).then((q) => q.length))
        : 0,
      count('/soporte', () =>
        institutionDesk.list({ tray: 'ALL', page: 1 }, signal).then((p) => p.waiting),
      ),
      count('/reclamaciones', () => institutionBook.list(false, 1, signal).then((p) => p.waiting)),
      count('/ventas', () => sales.list('REVIEW', '', 1, signal).then((p) => p.waiting)),
      count('/ventas/cuotas', () => sales.dues('LATE', '', 1, signal).then((p) => p.meta.total)),
    ]);
    return {
      '/por-calificar': grades,
      '/soporte': tickets,
      '/reclamaciones': complaints,
      '/ventas': payments,
      '/ventas/cuotas': dues,
    };
  }, path);
  return found ?? {};
}

/** Siempre a la vista, al pie del menú y separado de lo demás: no se confunde con una pantalla. */
function SignOut({ small = false, onSignOut }: { small?: boolean; onSignOut: () => void }) {
  return (
    <button
      type="button"
      onClick={onSignOut}
      title={small ? texts.home.signOut : undefined}
      className="border-frame-muted text-frame-ink hover:bg-frame-active rounded-button flex min-h-11 w-full items-center justify-center gap-2.5 border px-2.5 font-semibold"
    >
      <LogOut aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.9} />
      <span className={small ? 'sr-only' : ''}>{texts.home.signOut}</span>
    </button>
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
  onSignOut,
  onTurn,
  children,
}: {
  institution: Institution;
  me: Me;
  current: string;
  onSignOut: () => void;
  /** Quien tiene dos roles pasa del uno al otro. */
  onTurn?: (role: Role) => void;
  children: ReactNode;
}) {
  // A los más pequeños no se les llena de recuadros
  const child = institution.level === 'KINDER' && me.role === 'STUDENT';
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<'find' | 'create' | null>(null);
  const [small, setSmall] = useState(() => localStorage.getItem(SMALL) === '1');
  const [band, setBand] = useState<HTMLElement | null>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const items = menuOf(me, institution.template);
  const say = useSay();
  const other = otherRole(me);
  const path = usePath();
  // Quien entró con un apodo o mira para ayudar no busca, no crea ni recibe avisos
  const guest = me.guest === true || me.moodle === true || Boolean(me.visit);
  const staff = !me.visit && (me.role === 'TEACHER' || me.role === 'COORDINATOR');
  const waiting = useWaiting(me, items);
  // Solo en la pantalla de la herramienta, no en lo que se abre dentro
  const guide = !guest && path === current ? guideFor(me.role, current) : null;
  // «Ayuda» y la cuenta no están en el menú: no son el panel
  const here: Pick<MenuItem, 'label' | 'icon' | 'group'> | undefined = path.startsWith('/ayuda')
    ? { label: support.help.title, icon: CircleHelp }
    : isAccount(path)
      ? { label: t.account, icon: CircleUserRound }
      : current === '/' && path !== '/'
        ? undefined
        : screensOf(me, institution.template).find((item) => item.path === current);
  const name = here?.label ?? '';

  useEffect(() => {
    if (open) drawer.current?.showModal();
    else drawer.current?.close();
  }, [open]);

  useFinderKey(() => setDialog('find'), !guest);

  const shrink = () => {
    localStorage.setItem(SMALL, small ? '0' : '1');
    setSmall(!small);
  };

  return (
    <div
      className={`min-h-dvh lg:grid print:block! ${small ? 'lg:grid-cols-[4rem_1fr]' : 'lg:grid-cols-[15.75rem_1fr]'}`}
    >
      <a
        href="#contenido"
        className="bg-surface sr-only rounded-xl p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50"
      >
        {t.skip}
      </a>

      <aside className="bg-frame clean:border-line clean:border-r sticky top-0 hidden h-dvh grid-rows-[auto_1fr_auto_auto] lg:grid print:hidden!">
        <Brand institution={institution} small={small} />
        <div className="overflow-y-auto py-1">
          {!small && onTurn && <RoleSwitch me={me} onChoose={onTurn} />}
          <Nav
            items={items}
            level={institution.level}
            current={current}
            waiting={waiting}
            small={small}
          />
        </div>
        <div className="border-frame-active border-t p-2.5">
          <SignOut small={small} onSignOut={onSignOut} />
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
        {onTurn && <RoleSwitch me={me} onChoose={onTurn} />}
        <Nav
          items={items}
          level={institution.level}
          current={current}
          waiting={waiting}
          onGo={() => setOpen(false)}
        />
        {!guest && (
          <Link
            to="/ayuda"
            onClickCapture={() => setOpen(false)}
            className="text-frame-ink hover:bg-frame-active mx-2.5 mt-1 flex min-h-11 items-center gap-3 rounded-lg px-2.5 no-underline"
          >
            <CircleHelp aria-hidden="true" className="size-5.5 shrink-0" strokeWidth={1.8} />
            {support.help.title}
          </Link>
        )}
        <div className="bg-frame border-frame-active sticky -bottom-4 mt-2 border-t px-2.5 py-3">
          <SignOut onSignOut={onSignOut} />
        </div>
      </dialog>

      <div className="grid min-h-dvh grid-rows-[auto_1fr]">
        <header className="bar border-line bg-surface print:hidden sticky top-0 z-20 flex min-h-15 items-center gap-1 border-b px-3 py-2 sm:gap-2.5 lg:px-7">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={t.open}
            aria-expanded={open}
            className="hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full lg:hidden"
          >
            <MenuIcon aria-hidden="true" />
          </button>
          {here && (
            <p className="min-w-0 shrink truncate max-lg:hidden xl:mr-2">
              {here.group && (
                <span className="text-muted">{groupName(here.group, institution.level)} / </span>
              )}
              <span className="font-semibold">{here.label}</span>
            </p>
          )}
          <span className="flex-1 max-lg:hidden" />
          {!guest && (
            <button
              type="button"
              onClick={() => setDialog('find')}
              aria-keyshortcuts="Control+K"
              className="text-muted hover:bg-soft sm:border-line sm:bg-surface flex size-11 shrink-0 items-center justify-center gap-2.5 rounded-full sm:w-auto sm:flex-1 sm:justify-start sm:border-2 sm:px-3.5 sm:max-w-[27rem] lg:max-w-64 lg:min-w-44"
            >
              <Search aria-hidden="true" className="max-sm:text-ink size-5 shrink-0" />
              <span className="flex-1 truncate text-left max-sm:sr-only">{t.search}</span>
              <kbd className="font-sans border-line rounded-md border px-1.5 text-[0.8125rem] max-2xl:hidden">
                Ctrl K
              </kbd>
            </button>
          )}
          <span className="flex-1 lg:hidden" />
          {guide && <HowToButton key={current} guide={guide} name={name} />}
          {staff && (
            <button
              type="button"
              onClick={() => setDialog('create')}
              className="bg-accent text-on-accent rounded-button flex min-h-11 shrink-0 items-center gap-1 px-3 text-[0.9375rem] font-semibold hover:brightness-95 lg:min-h-9"
            >
              <Plus aria-hidden="true" className="size-5 sm:size-4" />
              <span className="max-sm:sr-only">{t.create}</span>
            </button>
          )}
          {!guest && (
            <>
              <Link
                to="/ayuda"
                aria-current={path.startsWith('/ayuda') ? 'page' : undefined}
                className="hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full max-sm:hidden"
              >
                <CircleHelp aria-hidden="true" className="size-6" strokeWidth={1.8} />
                <span className="sr-only">{support.help.title}</span>
              </Link>
              <Bell />
            </>
          )}
          <Menu
            label={t.account}
            actions={[
              { label: t.profile, run: () => navigate(ACCOUNT_PATH) },
              ...(other && onTurn
                ? [{ label: t.turn.to(say(other.name)), run: () => onTurn(other.role) }]
                : []),
              { label: texts.home.signOut, run: onSignOut },
            ]}
            triggerClass="hover:bg-soft aria-expanded:bg-soft flex min-h-11 min-w-11 items-center justify-center gap-2.5 rounded-xl xl:px-2"
            trigger={
              <>
                <span aria-hidden="true" className="grid text-right leading-tight max-xl:hidden">
                  <span className="max-w-40 truncate text-[0.9375rem] font-semibold">
                    {me.first_name} {me.last_name}
                  </span>
                  <span className="text-muted max-w-40 truncate text-sm">
                    {me.role_name ?? texts.roleNames[me.role]}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="bg-spark text-label-ink rounded-xl grid size-9 place-items-center text-sm font-bold"
                >
                  {initials(`${me.first_name} ${me.last_name}`)}
                </span>
              </>
            }
          />
        </header>
        <main id="contenido" className="min-w-0">
          <div ref={setBand} />
          <div className="page-frame">
            <TextToolsContext value={staff ? staffTools : learnerTools}>
              <ScreenIcon value={child || !here ? null : <here.icon />}>
                <ScreenName value={here?.label ?? null}>
                  <Head>
                    <BandSlot value={band}>{children}</BandSlot>
                  </Head>
                </ScreenName>
              </ScreenIcon>
            </TextToolsContext>
          </div>
        </main>
      </div>
      {!guest && !child && dialog === null && <EntryNotice />}
      {!guest && !child && (
        <Popups
          viewer={me.role}
          place={placeOf(path, { kinder: institution.level === 'KINDER', isTab })}
        />
      )}
      {dialog === 'find' && (
        <Finder me={me} template={institution.template} onClose={() => setDialog(null)} />
      )}
      {dialog === 'create' && (
        <Create me={me} template={institution.template} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}
