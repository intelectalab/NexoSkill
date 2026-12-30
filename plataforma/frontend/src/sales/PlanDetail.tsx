import { money, type WebPlan } from './api';
import { texts } from './texts';
import { useSay } from '../template';

const t = texts.plan;

/** Qué da un plan y a cuánto, para quien lo está mirando. */
export function PlanDetail({ plan }: { plan: WebPlan }) {
  const say = useSay();
  return (
    <>
      <h3 className="font-display text-xl font-bold break-words">{plan.title}</h3>
      {plan.price !== null && <p className="text-2xl font-bold">{t.monthly(money(plan.price))}</p>}
      {plan.summary && <p className="text-muted break-words">{plan.summary}</p>}
      <p className="font-semibold">{say(t.picks(plan.included, plan.courses.length))}</p>
      <ul className="grid list-disc gap-1 pl-5">
        {plan.courses.map((course) => (
          <li key={course} className="break-words">
            {course}
          </li>
        ))}
      </ul>
    </>
  );
}
