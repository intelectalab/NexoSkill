import { Hourglass } from 'lucide-react';

import type { MenuItem } from './menus';
import { texts } from './texts';

/** Una sección del menú que todavía no está construida. */
export function Soon({ item }: { item: MenuItem }) {
  const Icon = item.icon;
  return (
    <section className="grid gap-6">
      <h1 className="text-4xl font-bold">{item.label}</h1>
      <div className="border-line bg-surface grid justify-items-start gap-3 rounded-2xl border p-8">
        <span className="bg-soft text-brand-ink grid size-14 place-items-center rounded-full">
          <Icon aria-hidden="true" className="size-7" />
        </span>
        <p className="text-lg">{item.about}</p>
        <p className="text-muted flex items-center gap-2">
          <Hourglass aria-hidden="true" className="size-4" />
          {texts.shell.soon}
        </p>
      </div>
    </section>
  );
}
