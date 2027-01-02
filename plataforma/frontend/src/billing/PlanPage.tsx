import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { Check, X } from 'lucide-react';
import { PageTitle } from '../ui/PageTitle';
import { useState } from 'react';

import { soles } from '../money';
import { Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type MyPlan, myPlan, teacherPlan } from './api';
import { amount, countedName, methods, states, texts as t } from './texts';
import { BuyCredits } from './BuyCredits';
import { StudentMonths } from './StudentMonths';
import { Usage } from './Usage';
import { when } from './when';
import { Cut } from '../ui/Cut';

/** Lo que la institución tiene contratado con NexoSkill, y cuánto usa. */
export function PlanPage({ personal = false }: { personal?: boolean }) {
  const from = personal ? teacherPlan : myPlan;
  const [data, error] = useLoad(from.show, 'plan');
  const [asking, setAsking] = useState(false);
  const [sent, setSent] = useState(false);
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle>{personal ? t.mine : t.title}</PageTitle>
        {data?.plan && <Button onClick={() => setAsking(true)}>{t.want}</Button>}
      </header>
      {sent && (
        <p role="status" className="bg-ok-soft rounded-xl p-4">
          {t.ask.sent}
        </p>
      )}
      <Loaded value={data} error={error}>
        {({ plan }) =>
          plan ? (
            <>
              <Shown plan={plan} sheet={from.sheet} />
              {asking && (
                <Ask
                  plan={plan}
                  ask={from.ask}
                  personal={personal}
                  onSent={() => {
                    setAsking(false);
                    setSent(true);
                  }}
                  onClose={() => setAsking(false)}
                />
              )}
            </>
          ) : (
            <Empty title={t.none}>{t.noneAbout}</Empty>
          )
        }
      </Loaded>
      <BuyCredits personal={personal} />
    </section>
  );
}

function Shown({ plan, sheet }: { plan: MyPlan; sheet: (month: string) => string }) {
  return (
    <>
      <div className="border-line bg-surface grid gap-2 rounded-2xl border p-6">
        <p className="flex flex-wrap items-center gap-3">
          <strong className="text-2xl">{t.plan(plan.name)}</strong>
          <Tag
            ok={plan.state === 'ACTIVE'}
            warn={plan.state === 'LATE'}
            bad={plan.state === 'READ_ONLY'}
          >
            {states[plan.state]}
          </Tag>
        </p>
        <p>{when(plan)}</p>
      </div>
      {plan.next && (
        <div className="bg-warn-soft grid gap-2 rounded-2xl p-6">
          <h2 className="text-xl font-bold">{t.changes(plan.next.on)}</h2>
          <ul className="list-disc pl-6">
            {plan.next.changes.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="break-words whitespace-pre-line">{plan.next.note}</p>
          <p>{t.kept}</p>
        </div>
      )}
      {plan.thanks.length > 0 && (
        <div className="bg-ok-soft grid gap-1 rounded-2xl p-6">
          <h2 className="text-xl font-bold">{t.thanks}</h2>
          <ul className="list-disc pl-6">
            {plan.thanks.map((g) => (
              <li key={g.name}>{t.thanksOf(g.name, amount(g.key, g.limit), g.until)}</li>
            ))}
          </ul>
        </div>
      )}
      <section className="grid gap-4">
        <h2 className="text-2xl font-bold">{t.usage}</h2>
        <ul className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
          {plan.usage.map((of) => (
            <li key={of.key}>
              <Usage of={of} name={countedName(of)} />
            </li>
          ))}
        </ul>
        {!!plan.student_files_mb && (
          <p className="text-muted">{t.apart(amount('STORAGE_MB', plan.student_files_mb))}</p>
        )}
      </section>
      <StudentMonths months={plan.months ?? []} sheet={sheet} />
      <section className="grid gap-4">
        <h2 className="text-2xl font-bold">{t.includes}</h2>
        <ul className="grid gap-x-10 sm:grid-cols-2">
          {plan.features.map((f) => (
            <li key={f.key} className="border-line flex items-center gap-3 border-b py-2.5">
              {f.on ? (
                <Check aria-hidden="true" strokeWidth={3} className="text-ok size-5 shrink-0" />
              ) : (
                <X aria-hidden="true" className="text-muted size-5 shrink-0" />
              )}
              <span className={f.on ? '' : 'text-muted'}>{f.name}</span>
              <span className="sr-only">{f.on ? t.yes : t.no}</span>
            </li>
          ))}
          {plan.amounts.map((a) => (
            <li key={a.key} className="border-line flex justify-between gap-3 border-b py-2.5">
              <span>{a.name}</span>
              <strong className="tabular-nums">{amount(a.key, a.limit)}</strong>
            </li>
          ))}
        </ul>
      </section>
      <section className="grid gap-4">
        <h2 className="text-2xl font-bold">{t.payments}</h2>
        <Cut shown={plan.payments.length} total={plan.payments_total} last />
        {plan.payments.length === 0 ? (
          <p className="text-muted">{t.noPayments}</p>
        ) : (
          <ul className="sheet divide-line divide-y">
            {plan.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-3">
                <span className="grid">
                  <strong>{t.plan(p.plan_name)}</strong>
                  <span className="text-muted">{t.covers(p.covers_from, p.covers_to)}</span>
                </span>
                <span className="grid sm:text-right">
                  <strong className="tabular-nums">{soles(String(p.amount))}</strong>
                  <span className="text-muted break-all">
                    {methods[p.method]}. {t.operation(p.reference)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Ask({
  plan,
  ask,
  personal,
  onSent,
  onClose,
}: {
  plan: MyPlan;
  ask: typeof myPlan.ask;
  personal: boolean;
  onSent: () => void;
  onClose: () => void;
}) {
  const others = plan.plans.filter((p) => p.name !== plan.name && p.trial_days === null);
  const [chosen, setChosen] = useState(others[0]?.name ?? t.ask.other);
  const [message, setMessage] = useState('');
  const [coupon, setCoupon] = useState('');
  const form = useSubmit(async () => {
    await ask(chosen, message, coupon);
    onSent();
  });
  return (
    <Dialog title={t.ask.title} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-5">
        <p>{t.ask.about}</p>
        {form.message && <Notice>{form.message}</Notice>}
        {others.length > 0 && (
          <Select
            label={t.ask.plan}
            value={chosen}
            onChange={(e) => setChosen(e.target.value)}
            error={form.fields.plan}
            options={Object.fromEntries([
              ...others.map((p) => [
                p.name,
                `${p.name}, ${t.ask.month(soles(String(p.price_month)))}`,
              ]),
              [t.ask.other, t.ask.other],
            ])}
          />
        )}
        <TextArea
          label={t.ask.message}
          value={message}
          maxLength={800}
          rows={3}
          error={form.fields.message}
          onChange={(e) => setMessage(e.target.value)}
        />
        <Field
          label={t.ask.coupon}
          hint={t.ask.couponHint}
          maxLength={20}
          autoComplete="off"
          autoCapitalize="characters"
          value={coupon}
          error={form.fields.coupon}
          onChange={(e) => setCoupon(e.target.value)}
        />
        {!personal && <p className="text-muted">{t.ask.teacher}</p>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.ask.send}
          </Button>
          <Cancel onClose={onClose}>{t.ask.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
