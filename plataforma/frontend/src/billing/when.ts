import { soles } from '../leads/look';
import type { MyPlan } from './api';
import { texts as t } from './texts';

/** Hasta cuándo va el plan, o qué pasa si ya venció. */
export function when(plan: MyPlan): string {
  if (plan.ends_on === null) return t.open;
  if (plan.state === 'READ_ONLY') return t.readOnly(plan.closes_on ?? plan.ends_on);
  if (plan.state === 'LATE') return t.late(plan.ends_on);
  return plan.trial
    ? t.trialUntil(plan.ends_on)
    : t.renews(plan.ends_on, soles(String(plan.price)));
}
