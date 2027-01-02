import { Link } from '../ui/Link';
import type { MyPlan, Used } from './api';
import { countedName, texts as t } from './texts';
import { Usage } from './Usage';
import { when } from './when';

const share = ({ used, limit }: Used) => (limit === null ? -1 : used / Math.max(1, limit));

/** El plan en el panel: hasta cuándo va y las tres cosas de las que queda menos. */
export function PlanBox({ plan }: { plan: MyPlan }) {
  const tightest = [...plan.usage].sort((a, b) => share(b) - share(a)).slice(0, 3);
  return (
    <div className="grid gap-4">
      <p>
        <strong className="block text-lg">{t.plan(plan.name)}</strong>
        <span className="text-muted">{when(plan)}</span>
      </p>
      <ul className="grid gap-3">
        {tightest.map((of) => (
          <li key={of.key}>
            <Usage of={of} name={countedName(of)} />
          </li>
        ))}
      </ul>
      <Link
        to="/plan-y-consumo"
        className="text-brand-ink justify-self-start font-semibold underline"
      >
        {t.seeUse}
      </Link>
    </div>
  );
}
