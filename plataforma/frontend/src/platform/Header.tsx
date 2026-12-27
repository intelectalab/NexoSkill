import { texts as leads } from '../leads/texts';
import { hrefOf, navigate, usePath } from '../router';
import { texts as support } from '../support/texts';
import { type Admin, api, type Permission } from './api';
import { creditTexts } from './creditTexts';
import { plansTexts } from './plansTexts';
import { texts } from './texts';

const pages: [path: string, name: string, ...needs: Permission[]][] = [
  ['/', texts.list.title, 'institutions.view'],
  ['/portada', texts.landing.title, 'site'],
  ['/blog', texts.blog.title, 'site'],
  ['/prospectos', leads.crm, 'leads'],
  ['/uso', plansTexts.use.title, 'institutions.view', 'billing', 'plans'],
  ['/docentes', plansTexts.teachers.title, 'institutions.view', 'billing', 'plans'],
  ['/cobros', plansTexts.money.title, 'billing'],
  ['/planes', plansTexts.plans.title, 'plans', 'billing'],
  ['/creditos-ia', creditTexts.title, 'plans', 'billing'],
  ['/soporte', support.desk.title, 'support'],
  ['/reclamaciones', support.complaints.title, 'complaints'],
  ['/equipo', texts.team.title, 'team'],
];
/** Lo que su rol le deja abrir. El servidor lo comprueba también. */
export const pagesOf = (admin: Admin) =>
  pages.filter(([, , ...needs]) => needs.some((need) => admin.permissions.includes(need)));
export const pageAt = (path: string) =>
  pages.find(([to]) => to !== '/' && path.startsWith(to))?.[0] ?? '/';

export function Header({ admin, onLeave }: { admin: Admin; onLeave: () => void }) {
  const path = usePath();
  const current = pageAt(path);
  return (
    <header className="bg-side text-side-ink">
      <div className="mx-auto flex max-w-7xl flex-wrap items-end gap-x-3 gap-y-2 px-4 sm:gap-x-8 pt-3">
        <div className="self-center py-3">
          <p className="font-display text-xl font-bold">{texts.brand}</p>
        </div>
        <nav
          aria-label={texts.menu}
          className="order-last grid w-full grid-cols-2 gap-1 max-sm:pb-3 sm:flex sm:flex-wrap"
        >
          {pagesOf(admin).map(([to, name]) => (
            <a
              key={to}
              href={hrefOf(to)}
              aria-current={to === current ? 'page' : undefined}
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey || e.shiftKey) return;
                e.preventDefault();
                navigate(to);
              }}
              className="aria-[current=page]:bg-page aria-[current=page]:text-ink flex rounded-xl sm:rounded-b-none min-h-12 items-center px-3 sm:px-4 font-semibold no-underline not-aria-[current=page]:hover:bg-black/15"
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
