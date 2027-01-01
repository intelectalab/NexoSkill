import { Cancel } from '../ui/Cancel';
import { useState } from 'react';

import type { Person } from '../courses/api';
import { PersonPicker } from '../courses/PersonPicker';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { eachPart, money, type SaleOrder, sales } from './api';
import { texts as moduleTexts } from './moduleTexts';
import { PlanTable } from './PlanTable';
import { byHandHere, texts as t } from './texts';

export interface SaleStart {
  course?: string;
  person?: Person;
}

/** Una venta que se cobró fuera de la plataforma. */
export function Register({
  start = {},
  onDone,
  onClose,
}: {
  /** Lo que ya se sabe, si se viene de matricular a alguien. */
  start?: SaleStart;
  onDone: (order: SaleOrder) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [offers, error] = useLoad(sales.offers, 'offers');
  const bundles = offers?.bundles.filter((b) => b.ready) ?? [];
  const [buyer, setBuyer] = useState<Person | null>(start.person ?? null);
  const [draft, setDraft] = useState({
    product: start.course ?? '',
    amount: '',
    parts: 1,
    method: '',
    reference: '',
    whole: false,
    paid: 1,
  });
  const offered = offers?.data.find((c) => c.id === draft.product)?.modules ?? null;
  const plan = draft.whole ? null : offered;
  const form = useSubmit(async () =>
    onDone(
      await sales.register({
        student_id: buyer?.id ?? '',
        product_id: draft.product,
        bundle: bundles.some((b) => b.id === draft.product),
        amount: draft.amount,
        parts: draft.parts,
        method: draft.method,
        reference: draft.reference,
        ...(plan ? { modules: true, paid: draft.paid } : {}),
      }),
    ),
  );
  const change = (next: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...next }));
  const problem = form.message ?? error;
  return (
    <Dialog title={t.register} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        <p>{say(t.registerDetail)}</p>
        {problem && <Notice>{problem}</Notice>}
        {buyer ? (
          <div className="grid gap-1">
            <span className="font-semibold">{t.buyer}</span>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 break-words">
                {buyer.first_name} {buyer.last_name}
              </span>
              <Button look="plain" onClick={() => setBuyer(null)}>
                {t.change}
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-1">
            <PersonPicker
              role="STUDENT"
              label={t.buyer}
              exclude={[]}
              action={t.pick}
              onPick={setBuyer}
            />
            {form.fields.student_id && (
              <p role="alert" className="text-bad font-semibold">
                {form.fields.student_id}
              </p>
            )}
          </div>
        )}
        <Select
          label={t.product}
          options={{
            '': say(t.chooseProduct),
            ...Object.fromEntries((offers?.data ?? []).map((c) => [c.id, c.title])),
            ...Object.fromEntries(bundles.map((b) => [b.id, t.bundleName(b.title)])),
          }}
          value={draft.product}
          error={form.fields.product_id}
          onChange={(e) => {
            const price = [...(offers?.data ?? []), ...bundles].find(
              (p) => p.id === e.target.value,
            )?.price;
            change({ product: e.target.value, paid: 1, ...(price ? { amount: price } : {}) });
          }}
        />
        {offered && (
          <Select
            label={moduleTexts.register.how}
            options={moduleTexts.register.hows}
            value={draft.whole ? 'whole' : 'modules'}
            onChange={(e) => change({ whole: e.target.value === 'whole' })}
          />
        )}
        {plan ? (
          <>
            <PlanTable
              parts={plan.calendar}
              total={plan.total}
              by={plan.due_by}
              advance={plan.may_advance}
            />
            <Select
              label={moduleTexts.register.paid}
              options={Object.fromEntries(
                plan.calendar.map((_, i) => [
                  i + 1,
                  moduleTexts.register.paidOption(
                    i + 1,
                    money(
                      plan.calendar
                        .slice(0, i + 1)
                        .reduce((sum, p) => sum + Number(p.amount), 0)
                        .toFixed(2),
                    ),
                  ),
                ]),
              )}
              value={draft.paid}
              error={form.fields.paid}
              onChange={(e) => change({ paid: Number(e.target.value) })}
            />
          </>
        ) : (
          <>
            <Field
              label={t.amount}
              inputMode="decimal"
              value={draft.amount}
              maxLength={8}
              error={form.fields.amount}
              onChange={(e) => change({ amount: e.target.value })}
            />
            <Select
              label={t.parts}
              options={Object.fromEntries(
                Array.from({ length: 12 }, (_, i) => [i + 1, t.partsOption(i + 1)]),
              )}
              value={draft.parts}
              error={form.fields.parts}
              onChange={(e) => change({ parts: Number(e.target.value) })}
            />
            {draft.parts > 1 && Number(draft.amount) > 0 && (
              <p>{t.firstPart(money(eachPart(draft.amount, draft.parts)[0]))}</p>
            )}
          </>
        )}
        <Select
          label={t.method}
          options={{ '': t.chooseMethod, ...byHandHere() }}
          value={draft.method}
          error={form.fields.method}
          onChange={(e) => change({ method: e.target.value })}
        />
        <Field
          label={t.reference}
          value={draft.reference}
          maxLength={40}
          autoComplete="off"
          error={form.fields.reference}
          onChange={(e) => change({ reference: e.target.value })}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.registerYes}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
