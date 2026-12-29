import { Cancel } from '../ui/Cancel';
import { type ReactNode, useState } from 'react';

import type { Method, Period } from '../billing/api';
import { methods, periods } from '../billing/texts';
import { dayOf } from '../dates';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import {
  type OneClient,
  type PaymentInput,
  type Plan,
  type PlanKey,
  plansApi,
  type Subscription,
} from './plansApi';
import { offersTexts } from './offersTexts';
import { readLimit } from './Plans';
import { plansTexts } from './plansTexts';

const t = plansTexts.client;
interface Who {
  id: string;
  name: string;
  plan: Subscription | null;
}
interface FormProps {
  client: Who;
  onSaved: (next: OneClient) => void;
  onClose: () => void;
}

function Shell({
  title,
  form,
  action,
  onClose,
  children,
}: {
  title: string;
  form: ReturnType<typeof useSubmit>;
  action: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        {form.message && <Notice>{form.message}</Notice>}
        {children}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {action}
          </Button>
          <Cancel onClose={onClose}>{plansTexts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}

/** Espera la lista de planes antes de mostrar un formulario que los necesita. */
function WithPlans({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: (plans: Plan[]) => ReactNode;
}) {
  const [data, error] = useLoad(plansApi.all, 'plans');
  const plans = data?.plans.filter((p) => p.active && p.audience === 'INSTITUTION');
  return plans ? (
    children(plans)
  ) : (
    <Dialog title={title} onClose={onClose}>
      <Loaded value={null} error={error}>
        {() => null}
      </Loaded>
    </Dialog>
  );
}

const costOf = (plan: Plan | undefined, period: Period) =>
  plan === undefined || period === 'CYCLE'
    ? ''
    : String(period === 'YEAR' ? (plan.price_year ?? plan.price_month * 12) : plan.price_month);
const named = (plans: Plan[]) => Object.fromEntries(plans.map((p) => [p.id, p.name]));

export function PayForm(props: FormProps) {
  const title = plansTexts.money.registerTo(props.client.name);
  return (
    <WithPlans title={title} onClose={props.onClose}>
      {(plans) => (
        <Pay {...props} title={title} plans={plans.filter((p) => p.trial_days === null)} />
      )}
    </WithPlans>
  );
}

function Pay({
  client,
  plans,
  title,
  onSaved,
  onClose,
}: FormProps & { plans: Plan[]; title: string }) {
  const now = client.plan;
  const upgrades = now !== null && !now.trial && now.state === 'ACTIVE' && now.ends_on !== null;
  const [draft, setDraft] = useState<PaymentInput>(() => {
    const plan = plans.find((p) => p.id === now?.id) ?? plans[0];
    const period = now?.period ?? 'MONTH';
    return {
      kind: 'RENEW',
      plan_id: plan?.id ?? '',
      amount: now && !now.trial ? String(now.price) : costOf(plan, period),
      method: 'YAPE',
      reference: '',
      paid_on: dayOf(),
      period,
      covers_to: null,
      coupon: '',
    };
  });
  const form = useSubmit(async () => onSaved(await plansApi.pay(client.id, draft)));
  const put = (next: Partial<PaymentInput>) => setDraft((d) => ({ ...d, ...next }));
  /** Al cambiar de plan o de periodo se propone su precio. */
  const priced = (next: Partial<PaymentInput>) => {
    const { plan_id, period, kind } = { ...draft, ...next };
    put({
      ...next,
      amount:
        kind === 'UPGRADE'
          ? ''
          : costOf(
              plans.find((p) => p.id === plan_id),
              period,
            ),
    });
  };
  const offered = draft.kind === 'UPGRADE' ? plans.filter((p) => p.id !== now?.id) : plans;
  return (
    <Shell title={title} form={form} action={t.register} onClose={onClose}>
      {upgrades && plans.length > 1 && (
        <Select
          label={t.kind}
          options={t.kinds}
          value={draft.kind}
          error={form.fields.kind}
          onChange={(e) => {
            const kind = e.target.value as PaymentInput['kind'];
            const others = plans.filter((p) => p.id !== now.id);
            priced({ kind, plan_id: (kind === 'UPGRADE' ? others[0]?.id : now.id) ?? '' });
          }}
        />
      )}
      {draft.kind === 'UPGRADE' && <p className="text-muted">{t.upgradeAbout}</p>}
      <Select
        label={t.plan}
        options={named(offered)}
        value={draft.plan_id}
        error={form.fields.plan_id}
        onChange={(e) => priced({ plan_id: e.target.value })}
      />
      {draft.kind === 'RENEW' && (
        <Select
          label={t.period}
          options={periods}
          value={draft.period}
          error={form.fields.period}
          onChange={(e) => priced({ period: e.target.value as Period, covers_to: null })}
        />
      )}
      {(draft.period === 'CYCLE' || form.fields.covers_to) && draft.kind === 'RENEW' && (
        <Field
          label={t.coversTo}
          type="date"
          value={draft.covers_to ?? ''}
          error={form.fields.covers_to}
          onChange={(e) => put({ covers_to: e.target.value || null })}
        />
      )}
      <Field
        label={offersTexts.coupons.field}
        hint={offersTexts.coupons.fieldHint}
        maxLength={20}
        autoComplete="off"
        value={draft.coupon}
        error={form.fields.coupon}
        onChange={(e) => put({ coupon: e.target.value })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={t.amount}
          type="number"
          min={0}
          step="0.01"
          value={draft.amount}
          error={form.fields.amount}
          onChange={(e) => put({ amount: e.target.value })}
        />
        <Select
          label={t.method}
          options={methods}
          value={draft.method}
          error={form.fields.method}
          onChange={(e) => put({ method: e.target.value as Method })}
        />
        <Field
          label={t.reference}
          value={draft.reference}
          maxLength={60}
          error={form.fields.reference}
          onChange={(e) => put({ reference: e.target.value })}
        />
        <Field
          label={t.paidOn}
          type="date"
          value={draft.paid_on}
          error={form.fields.paid_on}
          onChange={(e) => put({ paid_on: e.target.value })}
        />
      </div>
    </Shell>
  );
}

export function PutPlan(props: FormProps) {
  const title = props.client.plan ? t.change : t.put;
  return (
    <WithPlans title={title} onClose={props.onClose}>
      {(plans) => <Put {...props} title={title} plans={plans} />}
    </WithPlans>
  );
}

function Put({
  client,
  plans,
  title,
  onSaved,
  onClose,
}: FormProps & { plans: Plan[]; title: string }) {
  const now = client.plan;
  const [draft, setDraft] = useState(() => {
    const plan = plans.find((p) => p.id === now?.id) ?? plans[0];
    return {
      plan_id: plan?.id ?? '',
      price: now ? String(now.price) : costOf(plan, 'MONTH'),
      period: now?.period ?? ('MONTH' as Period),
      ends_on: now?.ends_on ?? '',
    };
  });
  const form = useSubmit(async () =>
    onSaved(await plansApi.put(client.id, { ...draft, ends_on: draft.ends_on || null })),
  );
  const put = (next: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...next }));
  const price = (plan_id: string, period: Period) =>
    costOf(
      plans.find((p) => p.id === plan_id),
      period,
    );
  return (
    <Shell title={title} form={form} action={plansTexts.save} onClose={onClose}>
      <Select
        label={t.plan}
        options={named(plans)}
        value={draft.plan_id}
        error={form.fields.plan_id}
        onChange={(e) =>
          put({ plan_id: e.target.value, price: price(e.target.value, draft.period), ends_on: '' })
        }
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label={t.period}
          options={periods}
          value={draft.period}
          error={form.fields.period}
          onChange={(e) => {
            const period = e.target.value as Period;
            put({ period, price: price(draft.plan_id, period) });
          }}
        />
        <Field
          label={t.price}
          type="number"
          min={0}
          step="0.01"
          value={draft.price}
          error={form.fields.price}
          onChange={(e) => put({ price: e.target.value })}
        />
      </div>
      <Field
        label={t.paidUntil}
        hint={t.paidHint}
        type="date"
        value={draft.ends_on}
        error={form.fields.ends_on}
        onChange={(e) => put({ ends_on: e.target.value })}
      />
    </Shell>
  );
}

export function GrantForm({ client, keys, onSaved, onClose }: FormProps & { keys: PlanKey[] }) {
  const [draft, setDraft] = useState({
    key: keys[0]?.key ?? '',
    value: '',
    until: '',
    reason: '',
  });
  const [on, setOn] = useState(true);
  const feature = keys.find((k) => k.key === draft.key)?.kind === 'FEATURE';
  const form = useSubmit(async () =>
    onSaved(
      await plansApi.grant(client.id, {
        key: draft.key,
        value: feature ? (on ? null : 0) : readLimit(draft.key, draft.value),
        until: draft.until || null,
        reason: draft.reason,
      }),
    ),
  );
  const put = (next: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...next }));
  return (
    <Shell title={t.grant} form={form} action={plansTexts.save} onClose={onClose}>
      <Select
        label={t.what}
        options={Object.fromEntries(keys.map((k) => [k.key, k.name]))}
        value={draft.key}
        error={form.fields.key}
        onChange={(e) => put({ key: e.target.value, value: '' })}
      />
      {feature ? (
        <Check checked={on} onChange={(e) => setOn(e.target.checked)}>
          {t.include}
        </Check>
      ) : (
        <Field
          label={draft.key === 'STORAGE_MB' ? t.valueGb : t.value}
          hint={t.valueHint}
          type="number"
          min={0}
          value={draft.value}
          error={form.fields.value}
          onChange={(e) => put({ value: e.target.value })}
        />
      )}
      <Field
        label={t.untilDay}
        hint={t.untilHint}
        type="date"
        value={draft.until}
        error={form.fields.until}
        onChange={(e) => put({ until: e.target.value })}
      />
      <Field
        label={t.reason}
        value={draft.reason}
        maxLength={200}
        error={form.fields.reason}
        onChange={(e) => put({ reason: e.target.value })}
      />
    </Shell>
  );
}

export function VoidForm({ client, payment, onSaved, onClose }: FormProps & { payment: string }) {
  const [reason, setReason] = useState('');
  const form = useSubmit(async () => onSaved(await plansApi.void(client.id, payment, reason)));
  return (
    <Shell title={t.voidAsk} form={form} action={t.void} onClose={onClose}>
      <p>{t.voidAbout}</p>
      <Field
        label={t.reason}
        value={reason}
        maxLength={200}
        error={form.fields.reason}
        onChange={(e) => setReason(e.target.value)}
      />
    </Shell>
  );
}
