import { texts as leads } from '../leads/texts';
import { hrefOf, navigate, usePath } from '../router';
import { texts as support } from '../support/texts';
import { type Admin, api } from './api';
import { texts } from './texts';

const pages = [
  ['/', texts.list.title],
  ['/portada', texts.landing.title],
  ['/blog', texts.blog.title],
  ['/prospectos', leads.title],
  ['/soporte', support.desk.title],
  ['/reclamaciones', support.complaints.title],
] as const;

export function Header({ admin, onLeave }: { admin: Admin; onLeave: () => void }) {
  const path = usePath();
  const current = pages.find(([to]) => to !== '/' && path.startsWith(to))?.[0] ?? '/';
  return (
    <header className="bg-side text-side-ink">
      <div className="mx-auto flex max-w-7xl flex-wrap items-end gap-x-3 gap-y-2 px-4 sm:gap-x-8 pt-3">
        <div className="self-center py-3">
          <p className="font-display text-xl font-bold">{texts.brand}</p>
        </div>
        <nav
          aria-label={texts.menu}
          className="order-last grid w-full grid-cols-2 gap-1 max-sm:pb-3 sm:order-none sm:flex sm:w-auto sm:flex-1"
        >
          {pages.map(([to, name]) => (
            <a
              key={to}
              href={hrefOf(to)}
              aria-current={to === current ? 'page' : undefined}
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey || e.shiftKey) return;
                e.preventDefault();
                navigate(to);
              }}
              className="aria-[current=page]:bg-page aria-[current=page]:text-ink flex rounded-xl sm:rounded-b-none min-h-12 items-center px-3 sm:px-5 font-semibold no-underline not-aria-[current=page]:hover:bg-black/15"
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
