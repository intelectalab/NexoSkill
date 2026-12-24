import { groups } from './kinds';

/** Los tipos que ya tienen formulario, por grupo. */
export function KindGallery({ onPick }: { onPick: (kind: string) => void }) {
  const ready = groups.filter((g) => Object.keys(g.kinds).length > 0);
  return (
    <div className="grid gap-5">
      {ready.map((group) => (
        <section key={group.name} className="grid gap-3">
          <h3 className="text-lg font-bold">{group.name}</h3>
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {Object.entries(group.kinds).map(([code, { name, detail, icon: Icon }]) => (
              <li key={code}>
                <button
                  type="button"
                  onClick={() => onPick(code)}
                  className="border-line hover:bg-soft flex h-full min-h-16 w-full items-start gap-3 border-t px-2 py-3 text-left"
                >
                  <Icon aria-hidden="true" className="text-brand-ink size-7 shrink-0" />
                  <span>
                    <span className="block font-semibold">{name}</span>
                    <span className="text-muted block text-[15px]">{detail}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
