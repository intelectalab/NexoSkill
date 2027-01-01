import { Cancel } from '../ui/Cancel';
import { useDeferredValue, useState } from 'react';

import { PageNote, PageTitle } from '../ui/PageTitle';
import { many } from '../ai/texts';
import type { Method } from '../billing/api';
import { methods } from '../billing/texts';
import { day } from '../dates';
import { soles } from '../leads/look';
import { Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { Figures } from './Clients';
import { type CreditDesk, creditsApi, type PackInput, type Purchase } from './creditsApi';
import { creditTexts as t } from './creditTexts';
import { Cut } from '../ui/Cut';

const MOST_PACKS = 5;
const price = (n: number) => soles(n.toFixed(2));
const row = 'flex flex-wrap items-center gap-x-5 gap-y-2 py-3';

type Asking =
  | { kind: 'confirm' | 'reject' | 'refund'; purchase: Purchase }
  | { kind: 'gift'; id: string; name: string };

/** Los créditos de IA, del lado de quien los vende. */
export function Credits({ sets, charges }: { sets: boolean; charges: boolean }) {
  const [desk, error, setDesk] = useLoad(creditsApi.show, 'creditos');
  const [asking, setAsking] = useState<Asking | null>(null);
  const [q, setQ] = useState('');
  const search = useDeferredValue(q.trim().toLowerCase());
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className="grid gap-2">
        <PageTitle>{t.title}</PageTitle>
        <PageNote>{t.about}</PageNote>
      </header>
      <Loaded value={desk} error={error}>
        {(now) => {
          const pending = now.purchases.filter((p) => p.status === 'PENDING');
          const closed = now.purchases.filter((p) => p.status !== 'PENDING');
          return (
            <>
              {!now.ready && <p className="bg-warn-soft rounded-xl p-4">{t.notReady}</p>}
              <Figures
                list={[
                  [many(now.month_credits), t.figures.month],
                  [t.usd(now.month_usd), t.figures.cost],
                  [t.usd(now.today_usd), t.figures.today],
                  ...(now.month_credits > 0
                    ? [
                        [t.usd(now.month_usd / now.month_credits), t.figures.each] as [
                          string,
                          string,
                        ],
                      ]
                    : []),
                ]}
              />
              <section className="grid gap-2">
                <h2 className="text-2xl font-bold">{t.pending}</h2>
                {pending.length === 0 && <p className="text-muted">{t.noPending}</p>}
                <ul className="sheet divide-line divide-y empty:hidden">
                  {pending.map((p) => (
                    <li key={p.id} className={row}>
                      <span className="grid min-w-0 flex-1 basis-60">
                        <strong className="break-words">{p.client}</strong>
                        <span className="text-muted">
                          {t.order(p.credits, price(p.amount))}, {day(p.created_at)}
                        </span>
                      </span>
                      {charges && (
                        <span className="flex flex-wrap gap-2">
                          <Button
                            aria-label={t.confirmOf(p.client)}
                            onClick={() => setAsking({ kind: 'confirm', purchase: p })}
                          >
                            {t.confirm}
                          </Button>
                          <Button
                            look="plain"
                            aria-label={t.rejectOf(p.client)}
                            onClick={() => setAsking({ kind: 'reject', purchase: p })}
                          >
                            {t.reject}
                          </Button>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
              <Setup
                key={JSON.stringify([now.packs, now.tariffs, now.config])}
                now={now}
                sets={sets}
                onSaved={setDesk}
              />
              <section className="grid gap-3">
                <h2 className="text-2xl font-bold">{t.clients}</h2>
                <div className="max-w-md">
                  <Field
                    label={t.search}
                    type="search"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                  />
                </div>
                <ul className="sheet divide-line divide-y">
                  {now.clients
                    .filter((c) => c.name.toLowerCase().includes(search))
                    .map((c) => (
                      <li key={c.id} className={row}>
                        <strong className="min-w-0 flex-1 basis-60 break-words">{c.name}</strong>
                        <span className="tabular-nums">{t.balance(c.balance)}</span>
                        <span className="text-muted tabular-nums">
                          {t.used(c.used)}, {t.usd(c.usd)}
                        </span>
                        {charges && (
                          <Button
                            look="plain"
                            aria-label={t.giftTo(c.name)}
                            onClick={() => setAsking({ kind: 'gift', id: c.id, name: c.name })}
                          >
                            {t.gift}
                          </Button>
                        )}
                      </li>
                    ))}
                </ul>
              </section>
              <section className="grid gap-2">
                <h2 className="text-2xl font-bold">{t.sales}</h2>
                {closed.length === 0 && <p className="text-muted">{t.noSales}</p>}
                <Cut shown={now.purchases.length} total={now.purchases_total} last />
                <ul className="sheet divide-line divide-y empty:hidden">
                  {closed.map((p) => (
                    <li key={p.id} className={row}>
                      <span className="grid min-w-0 flex-1 basis-60">
                        <strong className="break-words">{p.client}</strong>
                        <span className="text-muted break-words">
                          {t.order(p.credits, price(p.amount))}, {day(p.paid_at ?? p.created_at)}
                          {p.method && `. ${methods[p.method]} ${p.reference ?? ''}`}
                          {p.note && `. ${p.note}`}
                        </span>
                      </span>
                      <Tag ok={p.status === 'PAID'} warn={p.status === 'PENDING'}>
                        {t.status[p.status]}
                      </Tag>
                      {charges && p.status === 'PAID' && (
                        <Button
                          look="plain"
                          aria-label={t.refundOf(p.client)}
                          onClick={() => setAsking({ kind: 'refund', purchase: p })}
                        >
                          {t.refund}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
              {asking && (
                <Ask
                  asking={asking}
                  onDone={(next) => {
                    setDesk(next);
                    setAsking(null);
                  }}
                  onClose={() => setAsking(null)}
                />
              )}
            </>
          );
        }}
      </Loaded>
    </section>
  );
}

function Setup({
  now,
  sets,
  onSaved,
}: {
  now: CreditDesk;
  sets: boolean;
  onSaved: (next: CreditDesk) => void;
}) {
  const [packs, setPacks] = useState(now.packs);
  const [tariffs, setTariffs] = useState(
    () => Object.fromEntries(Object.entries(now.tariffs)) as Record<string, number | string>,
  );
  const [config, setConfig] = useState(now.config);
  const form = useSubmit(async () => {
    onSaved(await creditsApi.save({ packs, tariffs: tariffs as CreditDesk['tariffs'], ...config }));
  });
  const change = (at: number, next: Partial<PackInput>) =>
    setPacks(packs.map((p, i) => (i === at ? { ...p, ...next } : p)));
  const lasts = { 1: t.lasts[1], 12: t.lasts[12] };
  const e = form.fields;
  return (
    <form
      onSubmit={form.onSubmit}
      noValidate
      className="border-line bg-surface rounded-2xl border p-5"
    >
      <fieldset disabled={!sets} className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <h2 className="text-2xl font-bold">{t.packs}</h2>
        {form.message && <Notice>{form.message}</Notice>}
        {packs.map((p, i) => (
          <div key={i} className="grid items-start gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
            <Field
              label={t.packCredits}
              type="number"
              min={1}
              value={p.credits}
              error={e[`packs.${String(i)}.credits`]}
              onChange={(x) => change(i, { credits: x.target.value })}
            />
            <Field
              label={t.packPrice}
              type="number"
              min={0}
              step="0.01"
              value={p.price}
              error={e[`packs.${String(i)}.price`]}
              onChange={(x) => change(i, { price: x.target.value })}
            />
            <Select
              label={t.packLasts}
              options={lasts}
              value={String(p.valid_months)}
              onChange={(x) => change(i, { valid_months: Number(x.target.value) })}
            />
            {sets && (
              <Button
                look="plain"
                className="sm:mt-7"
                onClick={() => setPacks(packs.filter((_, n) => n !== i))}
              >
                {t.removePack(i + 1)}
              </Button>
            )}
          </div>
        ))}
        {sets && packs.length < MOST_PACKS && (
          <Button
            look="plain"
            className="justify-self-start"
            onClick={() =>
              setPacks([...packs, { id: null, credits: '', price: '', valid_months: 12 }])
            }
          >
            {t.addPack}
          </Button>
        )}
        <h3 className="text-xl font-bold">{t.tariffs}</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(Object.keys(t.tariff) as (keyof typeof t.tariff)[]).map((code) => (
            <Field
              key={code}
              label={t.tariff[code]}
              type="number"
              min={1}
              value={tariffs[code] ?? ''}
              error={e[`tariffs.${code}`]}
              onChange={(x) => setTariffs({ ...tariffs, [code]: x.target.value })}
            />
          ))}
        </div>
        <div className="grid items-start gap-4 sm:grid-cols-3">
          <Select
            label={t.planLasts}
            options={lasts}
            value={String(config.plan_valid_months)}
            onChange={(x) => setConfig({ ...config, plan_valid_months: Number(x.target.value) })}
          />
          <Field
            label={t.daily}
            hint={t.dailyHint}
            type="number"
            min={0}
            step="0.01"
            value={config.daily_usd}
            error={e.daily_usd}
            onChange={(x) => setConfig({ ...config, daily_usd: x.target.value })}
          />
          <Field
            label={t.dailyFree}
            type="number"
            min={0}
            step="0.01"
            value={config.daily_free_usd}
            error={e.daily_free_usd}
            onChange={(x) => setConfig({ ...config, daily_free_usd: x.target.value })}
          />
          <Field
            label={t.storageGb}
            hint={t.storageGbHint}
            type="number"
            min={0}
            step="0.0001"
            value={config.storage_gb_usd ?? ''}
            error={e.storage_gb_usd}
            onChange={(x) => setConfig({ ...config, storage_gb_usd: x.target.value || null })}
          />
        </div>
        <p className="text-muted">{t.future}</p>
        {sets && (
          <Button type="submit" className="justify-self-start" disabled={form.busy}>
            {t.save}
          </Button>
        )}
      </fieldset>
    </form>
  );
}

function Ask({
  asking,
  onDone,
  onClose,
}: {
  asking: Asking;
  onDone: (next: CreditDesk) => void;
  onClose: () => void;
}) {
  const [method, setMethod] = useState<Method>('YAPE');
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const [count, setCount] = useState('50');
  const form = useSubmit(async () => {
    onDone(
      asking.kind === 'gift'
        ? await creditsApi.gift(asking.id, count, reason)
        : asking.kind === 'confirm'
          ? await creditsApi.confirm(asking.purchase.id, method, reference)
          : await creditsApi[asking.kind](asking.purchase.id, reason),
    );
  });
  const [title, about, action] =
    asking.kind === 'gift'
      ? [t.giftTo(asking.name), t.giftAbout, t.gift]
      : asking.kind === 'confirm'
        ? [t.confirmOf(asking.purchase.client), t.confirmAbout, t.confirm]
        : asking.kind === 'reject'
          ? [t.rejectOf(asking.purchase.client), '', t.close]
          : [
              t.refundOf(asking.purchase.client),
              t.refundAbout(asking.purchase.remaining ?? 0),
              t.refund,
            ];
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        {form.message && <Notice>{form.message}</Notice>}
        {asking.kind !== 'gift' && (
          <p className="font-semibold">
            {t.order(asking.purchase.credits, price(asking.purchase.amount))}
          </p>
        )}
        {about && <p>{about}</p>}
        {asking.kind === 'confirm' ? (
          <>
            <Select
              label={t.method}
              options={methods}
              value={method}
              error={form.fields.method}
              onChange={(e) => setMethod(e.target.value as Method)}
            />
            <Field
              label={t.reference}
              value={reference}
              maxLength={60}
              error={form.fields.reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </>
        ) : (
          <>
            {asking.kind === 'gift' && (
              <Field
                label={t.giftCount}
                type="number"
                min={1}
                value={count}
                error={form.fields.credits}
                onChange={(e) => setCount(e.target.value)}
              />
            )}
            <Field
              label={t.reason}
              value={reason}
              maxLength={200}
              error={form.fields.note ?? form.fields.reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {action}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
