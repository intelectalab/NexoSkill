import { Link } from '../ui/Link';
import { texts } from './texts';

const t = texts.beyondPlan;

/** Una línea en la pantalla de algo que el plan no trae: lo que ya existe se sigue viendo. */
export function BeyondPlan({ name, plan }: { name: string; plan: boolean }) {
  return (
    <p className="bg-soft mb-6 rounded-xl p-4">
      {t.says(name)}{' '}
      {plan ? (
        <Link to="/plan-y-consumo" className="text-brand-ink font-semibold underline">
          {t.see}
        </Link>
      ) : (
        t.ask
      )}
    </p>
  );
}
