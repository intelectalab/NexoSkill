import { hrefOf, navigate, usePath } from '../router';
import { Button } from '../ui/Button';
import { type Admin, api } from './api';
import { texts } from './texts';

const pages = [
  ['/', texts.list.title],
  ['/portada', texts.landing.title],
] as const;

export function Header({ admin, onLeave }: { admin: Admin; onLeave: () => void }) {
  const path = usePath();
  return (
    <header className="border-line bg-surface border-b">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-2 px-4 py-3">
        <p className="text-brand-ink font-bold">{texts.brand}</p>
        <nav aria-label={texts.menu} className="flex flex-1 flex-wrap gap-2">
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
              className="aria-[current=page]:bg-brand aria-[current=page]:text-on-brand hover:bg-soft rounded-button flex min-h-11 items-center px-4 font-semibold"
            >
              {name}
            </a>
          ))}
        </nav>
        <span className="text-muted">{admin.name}</span>
        <Button look="plain" onClick={() => void api.logout().then(onLeave, onLeave)}>
          {texts.list.logout}
        </Button>
      </div>
    </header>
  );
}
