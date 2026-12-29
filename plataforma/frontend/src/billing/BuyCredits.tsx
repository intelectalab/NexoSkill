import { Cancel } from '../ui/Cancel';
import { useState } from 'react';

import { type Pack, shop, teacherShop } from '../ai/api';
import { credits, texts } from '../ai/texts';
import { day } from '../dates';
import { soles } from '../leads/look';
import { Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';

const t = texts.shop;
const price = (n: number) => soles(n.toFixed(2));

/** Comprar créditos de IA. Es el único lugar donde se ven sus precios. */
export function BuyCredits({ personal }: { personal: boolean }) {
  const from = personal ? teacherShop : shop;
  const [data, error, setData] = useLoad(from.show, 'creditos');
  const [buying, setBuying] = useState<Pack | null>(null);
  if (error) return <Notice>{error}</Notice>;
  if (!data || (data.packs.length === 0 && data.purchases.length === 0)) return null;
  const waiting = data.purchases.filter((p) => p.status === 'PENDING');
  const closed = data.purchases.filter((p) => p.status !== 'PENDING');
  return (
    <section className="grid gap-4">
      <div className="grid gap-1">
        <h2 className="text-2xl font-bold">{t.title}</h2>
        <p>
          {t.about} {t.have(data.balance)}
        </p>
      </div>
      {waiting.map((p) => (
        <p key={p.id} role="status" className="bg-warn-soft rounded-xl p-4">
          <strong>{t.ordered}.</strong> {t.pending(p.credits, price(p.amount))}
        </p>
      ))}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data.packs.map((p) => (
          <li
            key={p.id}
            className="border-line bg-surface grid content-start gap-2 rounded-2xl border p-5"
          >
            <strong className="text-xl">{credits(p.credits)}</strong>
            <span className="text-3xl font-bold tabular-nums">{price(p.price)}</span>
            <span className="text-muted">
              {t.each(
                `S/ ${(p.price / p.credits).toFixed(2)}`,
                Math.floor(p.credits / data.question),
              )}
            </span>
            <span className="font-semibold">{t.lasts(p.valid_months)}</span>
            <Button
              className="mt-2 justify-self-start"
              aria-label={t.buyThis(p.credits)}
              onClick={() => setBuying(p)}
            >
              {t.buy}
            </Button>
          </li>
        ))}
      </ul>
      {data.packs.length > 0 && <p className="text-muted">{t.once}</p>}
      {closed.length > 0 && (
        <>
          <h3 className="text-xl font-bold">{t.history}</h3>
          <ul className="sheet divide-line divide-y">
            {closed.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-3">
                <strong>{credits(p.credits)}</strong>
                <span className="tabular-nums">{price(p.amount)}</span>
                <span className="text-muted">{day(p.paid_at ?? p.created_at)}</span>
                <Tag ok={p.status === 'PAID'} warn={p.status === 'PENDING'}>
                  {t.status[p.status]}
                </Tag>
              </li>
            ))}
          </ul>
        </>
      )}
      {buying && (
        <Order
          pack={buying}
          onClose={() => setBuying(null)}
          onOrder={async () => {
            setData(await from.buy(buying.id));
            setBuying(null);
          }}
        />
      )}
    </section>
  );
}

function Order({
  pack,
  onOrder,
  onClose,
}: {
  pack: Pack;
  onOrder: () => Promise<void>;
  onClose: () => void;
}) {
  const form = useSubmit(onOrder);
  return (
    <Dialog title={t.buyThis(pack.credits)} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-4">
        {form.message && <Notice>{form.message}</Notice>}
        <p className="text-lg font-semibold">{t.confirm(pack.credits, price(pack.price))}</p>
        <p>{t.how}</p>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.order}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
