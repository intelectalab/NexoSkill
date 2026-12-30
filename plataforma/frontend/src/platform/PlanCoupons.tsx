import { Cancel } from '../ui/Cancel';
import { PageNote, PageTitle } from '../ui/PageTitle';
import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { dayOf, plainDay } from '../dates';
import { card, Tag } from '../participation/common';
import { useOpening } from '../router';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { offersApi, type PlanCoupon, type PlanCouponInput } from './offersApi';
import { offersTexts } from './offersTexts';

const t = offersTexts.coupons;

/** Los descuentos de un pago del plan. Quien solo cobra los mira; quien arma los planes los cambia. */
export function PlanCoupons({ edits }: { edits: boolean }) {
  const [list, error, setList] = useLoad(offersApi.coupons, 'plan-coupons');
  const [editing, setEditing] = useState<PlanCoupon | 'new' | null>(null);
  useOpening(edits, () => setEditing('new'));
  const add = edits && <Button onClick={() => setEditing('new')}>{t.add}</Button>;
  return (
    <main className="page-frame grid gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-[70ch]">
          <PageTitle>{t.title}</PageTitle>
          <PageNote>{t.about}</PageNote>
        </div>
        {add}
      </header>
      <Loaded value={list} error={error}>
        {(coupons) =>
          coupons.length === 0 ? (
            <Empty action={add}>{t.empty}</Empty>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2">
              {coupons.map((c) => (
                <li key={c.id} className={card}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="grid min-w-0 gap-1">
                      <h2 className="text-xl font-bold break-all">{c.code}</h2>
                      <p>{t.off(c.percent)}</p>
                      <p className="text-muted">
                        {t.dates(plainDay(c.starts_on), plainDay(c.ends_on))}
                      </p>
                      <p>{t.uses(c.used, c.max_uses)}</p>
                    </div>
                    <Tag ok={c.state === 'LIVE'} warn={c.state === 'WAITING'}>
                      {t.states[c.state]}
                    </Tag>
                  </div>
                  {edits && (
                    <Button
                      look="plain"
                      className="justify-self-start"
                      aria-label={`${t.edit}: ${c.code}`}
                      onClick={() => setEditing(c)}
                    >
                      {t.edit}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {editing && (
        <CouponForm
          coupon={editing === 'new' ? null : editing}
          onSaved={(next) => {
            setList(next);
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </main>
  );
}

function CouponForm({
  coupon,
  onSaved,
  onClose,
}: {
  coupon: PlanCoupon | null;
  onSaved: (next: PlanCoupon[]) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<PlanCouponInput>(() => ({
    code: coupon?.code ?? '',
    percent: String(coupon?.percent ?? 10),
    max_uses: String(coupon?.max_uses ?? 20),
    starts_on: coupon?.starts_on ?? dayOf(),
    ends_on: coupon?.ends_on ?? '',
    active: coupon?.active ?? true,
  }));
  const form = useSubmit(async () =>
    onSaved(await offersApi.saveCoupon(coupon?.id ?? null, draft)),
  );
  const field = (name: Exclude<keyof PlanCouponInput, 'active'>) => ({
    value: draft[name],
    error: form.fields[name],
    onChange: (e: { target: { value: string } }) =>
      setDraft((now) => ({ ...now, [name]: e.target.value })),
  });
  return (
    <Dialog title={coupon ? t.editTitle : t.add} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.code}
          hint={t.codeHint}
          maxLength={20}
          autoComplete="off"
          autoCapitalize="characters"
          {...field('code')}
        />
        <Field label={t.percent} inputMode="numeric" maxLength={2} {...field('percent')} />
        <Field label={t.maxUses} inputMode="numeric" maxLength={5} {...field('max_uses')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.startsOn} type="date" {...field('starts_on')} />
          <Field label={t.endsOn} type="date" {...field('ends_on')} />
        </div>
        <Check
          checked={draft.active}
          onChange={(e) => setDraft((now) => ({ ...now, active: e.target.checked }))}
        >
          {t.active}
        </Check>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.save}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
