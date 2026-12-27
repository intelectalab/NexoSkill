import { useSay } from '../template';
import { Link } from '../ui/Link';
import { plain } from '../ui/plain';
import { useLoad } from '../ui/useLoad';
import { money, shop } from './api';
import { texts } from './texts';

const t = texts.shopBlock;
const SHOWN = 4;

/** En el inicio: lo que todavía no lleva. Si ya lleva todo, o no hay nada en venta, no aparece. */
export function ShopBlock() {
  const say = useSay();
  const [catalog] = useLoad(shop.catalog, 'catalog');
  if (catalog === null) return null;
  // Lo que está probando ya sale entre sus cursos
  const items = [
    ...(catalog.subscription ? [] : catalog.plans).map((plan) => ({
      ...plan,
      cost: texts.plan.monthly(money(plan.price)),
    })),
    ...[...catalog.data.filter(({ trial }) => !trial), ...catalog.bundles]
      .filter(({ enrolled, order }) => !enrolled && order === null)
      .map((item) => ({
        ...item,
        cost:
          'with_key' in item && item.with_key != null ? texts.catalog.gratis : money(item.price),
      })),
  ];
  if (items.length === 0) return null;
  return (
    <section className="grid gap-3">
      <h2 className="text-2xl font-bold">{say(t.title)}</h2>
      <ul className="divide-line border-line divide-y border-y">
        {items.slice(0, SHOWN).map((item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-2 py-3"
          >
            <span className="grid min-w-0 flex-1 basis-56">
              <span className="font-semibold break-words">{item.title}</span>
              {item.summary && (
                <span className="text-muted line-clamp-2 break-words">{plain(item.summary)}</span>
              )}
            </span>
            <span className="font-semibold">{item.cost}</span>
          </li>
        ))}
      </ul>
      <Link
        to="/catalogo"
        className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold"
      >
        {say(items.length > SHOWN ? t.all(items.length) : t.see)}
      </Link>
    </section>
  );
}
