import { Cancel } from '../ui/Cancel';
import { useState } from 'react';

import { navigate } from '../router';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useSubmit } from '../ui/useSubmit';
import { eachPart, type ModulePlan, money, type Quote, shop } from './api';
import { texts as moduleTexts } from './moduleTexts';
import { PlanRules, PlanTable } from './PlanTable';
import { texts } from './texts';

const t = texts.catalog;

export interface Buying {
  id: string;
  title: string;
  price: string;
  parts: number;
  bundle: boolean;
  modules?: ModulePlan | null | undefined;
}

/** Antes de pedirlo: con qué cupón y en cuántas cuotas. */
export function Buy({ item, onClose }: { item: Buying; onClose: () => void }) {
  const [code, setCode] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const plan = item.modules ?? null;
  const [parts, setParts] = useState(plan ? item.parts : 1);
  const full = quote?.full ?? plan?.full ?? null;
  const total = plan && full !== null && parts === 1 ? full : (quote?.total ?? item.price);
  const check = useSubmit(async () => setQuote(await shop.quote(item.id, item.bundle, code)));
  const form = useSubmit(async () => {
    await shop.buy(item.id, item.bundle, { parts, coupon: code.trim() });
    navigate('/catalogo/compras');
  });
  const [each, last] = eachPart(total, parts);
  const problem = form.message ?? check.message ?? form.fields.course;
  return (
    <Dialog title={t.buyTitle(item.title)} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-5">
        {problem && <Notice>{problem}</Notice>}
        <Field
          label={t.coupon}
          value={code}
          maxLength={20}
          autoComplete="off"
          autoCapitalize="characters"
          error={form.fields.coupon ?? check.fields.coupon}
          onChange={(e) => {
            setCode(e.target.value);
            setQuote(null);
          }}
          suffix={
            <Button look="plain" disabled={check.busy || code.trim() === ''} onClick={check.run}>
              {t.apply}
            </Button>
          }
        />
        {plan && full !== null && (
          <>
            <Select
              label={moduleTexts.buy.how}
              options={{
                [item.parts]: moduleTexts.buy.apart,
                1: moduleTexts.buy.together(money(full), plan.full_discount),
              }}
              value={parts}
              error={form.fields.parts}
              onChange={(e) => setParts(Number(e.target.value))}
            />
            {parts > 1 && (
              <PlanTable
                parts={quote?.calendar ?? plan.calendar}
                total={null}
                by={plan.due_by}
                advance={plan.may_advance}
              />
            )}
            <PlanRules plan={plan} />
          </>
        )}
        {!plan && item.parts > 1 && (
          <Select
            label={t.howMany}
            options={Object.fromEntries(
              Array.from({ length: item.parts }, (_, i) => i + 1).map((n) => [
                n,
                n === 1 ? t.once : t.partsOf(n, money(eachPart(total, n)[0])),
              ]),
            )}
            value={parts}
            error={form.fields.parts}
            onChange={(e) => setParts(Number(e.target.value))}
          />
        )}
        <div role="status" className="grid gap-1">
          {quote && <p className="text-ok font-semibold">{t.applied(money(quote.discount))}</p>}
          <p className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-semibold">{t.total}</span>
            <span className="text-2xl font-bold">{money(total)}</span>
          </p>
          {plan && parts > 1 && <p>{moduleTexts.buy.today(money(quote?.start ?? plan.start))}</p>}
          {!plan && parts > 1 && (
            <p>
              {t.monthly} {each !== last && t.lastPart(money(last))}
            </p>
          )}
        </div>
        <p className="text-muted">{t.notYet}</p>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.buyYes}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
