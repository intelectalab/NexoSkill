import { useState } from 'react';

import { eachPart, money, type Offer, sales } from '../../sales/api';
import { partsOptions } from '../../sales/Products';
import { texts as saleTexts } from '../../sales/texts';
import { useSay } from '../../template';
import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { Select } from '../../ui/Select';
import { useAutosave } from '../../ui/useAutosave';
import { Options } from './controls';
import { texts } from './texts';

const t = texts.sale;
type Kind = keyof typeof t.kinds;

/** «100», «100.5» o «100,50». */
const isPrice = (text: string) =>
  /^\d{1,6}([.,]\d{1,2})?$/.test(text.trim()) && Number(text.replace(',', '.')) > 0;

/** Cuánto cuesta y en cuántas veces se paga. El mismo precio que se ve en «Ventas». */
export function Sale({ offer, onChange }: { offer: Offer; onChange: (offer: Offer) => void }) {
  const say = useSay();
  const [kind, setKind] = useState<Kind>(
    offer.price === null || !offer.listed ? 'none' : offer.parts > 1 ? 'parts' : 'one',
  );
  const [price, setPrice] = useState(offer.price ?? '');
  const { change, fields, message } = useAutosave<Offer>(
    async (next) => {
      const { price: cost, parts = 1, listed = false, free = 0, featured = false } = next;
      if (!cost) return;
      await sales.price(offer.id, { price: cost, parts, listed, free, featured });
    },
    { together: true },
  );
  const set = (next: Partial<Offer>, cost = price) => {
    const whole = { ...offer, ...next };
    onChange(whole);
    if (isPrice(cost)) change({ ...whole, price: cost.trim().replace(',', '.') });
  };
  const known = isPrice(price) ? price.trim().replace(',', '.') : null;
  return (
    <>
      <Options
        label={texts.names.sale}
        options={t.kinds}
        value={kind}
        onPick={(next: Kind) => {
          setKind(next);
          set({
            listed: next !== 'none',
            parts: next === 'parts' ? Math.max(2, offer.parts) : 1,
            ...(next === 'none' ? { featured: false } : {}),
          });
        }}
      />
      {message && <Notice>{message}</Notice>}
      {kind !== 'none' && (
        <>
          <div className="grid items-start gap-5 sm:grid-cols-2">
            <Field
              label={t.price}
              inputMode="decimal"
              maxLength={9}
              value={price}
              onChange={(e) => {
                setPrice(e.target.value);
                set(
                  { price: isPrice(e.target.value) ? e.target.value.replace(',', '.') : null },
                  e.target.value,
                );
              }}
              error={fields.price}
            />
            {kind === 'parts' && (
              <Select
                label={t.parts}
                options={Object.fromEntries(
                  Object.entries(partsOptions).filter(([n]) => Number(n) > 1),
                )}
                value={offer.parts}
                onChange={(e) => set({ parts: Number(e.target.value) })}
                error={fields.parts}
              />
            )}
          </div>
          <div className="border-line grid gap-1 rounded-xl border p-4">
            <p className="font-bold">{t.buyer}</p>
            {known === null ? (
              <p className="text-muted">{t.writePrice}</p>
            ) : (
              <>
                <p>{t.total(money(known))}</p>
                {offer.parts > 1 && (
                  <p>
                    {saleTexts.catalog.upTo(offer.parts, money(eachPart(known, offer.parts)[0]))}
                  </p>
                )}
              </>
            )}
          </div>
          {offer.sections > 1 && (
            <Select
              label={saleTexts.free}
              options={Object.fromEntries(
                Array.from({ length: Math.min(4, offer.sections) }, (_, n) => [
                  n,
                  saleTexts.freeOption(n),
                ]),
              )}
              value={offer.free}
              onChange={(e) => set({ free: Number(e.target.value) })}
              error={fields.free}
            />
          )}
          <Check checked={offer.featured} onChange={(e) => set({ featured: e.target.checked })}>
            {say(saleTexts.featured)}
          </Check>
        </>
      )}
    </>
  );
}
