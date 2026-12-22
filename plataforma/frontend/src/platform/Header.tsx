import { hrefOf, navigate, usePath } from '../router';
import { type Admin, api } from './api';
import { texts } from './texts';

const pages = [
  ['/', texts.list.title],
  ['/portada', texts.landing.title],
] as const;

export function Header({ admin, onLeave }: { admin: Admin; onLeave: () => void }) {
  const path = usePath();
  return (
    <header className="bg-side text-side-ink">
      <div className="mx-auto flex max-w-7xl flex-wrap items-end gap-x-3 gap-y-2 px-4 sm:gap-x-8 pt-3">
        <div className="self-center py-3">
          <p className="font-display text-xl font-bold">{texts.brand}</p>
        </div>
        <nav
          aria-label={texts.menu}
          className="order-last flex w-full gap-1 sm:order-none sm:w-auto sm:flex-1"
        >
          {pages.map(([to, name]) => (
            <a
              key={to}
              href={hrefOf(to)}
              aria-current={(path === '/portada') === (to === '/portada') ? 'page' : undefined}
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey || e.shiftKey) return;
                e.preventDefault();
                navigate(to);
              }}
              className="aria-[current=page]:bg-page aria-[current=page]:text-ink rounded-t-xl flex min-h-12 items-center px-5 font-semibold no-underline not-aria-[current=page]:hover:bg-black/15"
            >
              {name}
            </a>
          ))}
        </nav>
        <span className="text-side-muted hidden self-center sm:inline">{admin.name}</span>
        <button
          type="button"
          className="rounded-button ml-auto min-h-11 self-center px-4 font-semibold underline hover:bg-black/15"
          onClick={() => void api.logout().then(onLeave, onLeave)}
        >
          {texts.list.logout}
        </button>
      </div>
    </header>
  );
}
