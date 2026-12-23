import { useState } from 'react';

import { card } from '../participation/common';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Offer, sales } from './api';
import { texts as t } from './texts';

/** Cómo le pagan a la institución y cuánto cuesta cada curso. */
export function Prices() {
  const say = useSay();
  const [offers, error] = useLoad(sales.offers, 'offers');
  return (
    <Loaded value={offers} error={error}>
      {({ data, instructions }) => (
        <div className="grid max-w-3xl gap-8">
          <HowToPay instructions={instructions} />
          <section className="grid gap-3">
            <h2 className="text-2xl font-bold">{say(t.coursePrices)}</h2>
            <p className="text-muted">{say(t.coursePricesHint)}</p>
            {data.length === 0 ? (
              <p className="text-lg">{say(t.noCourses)}</p>
            ) : (
              <ul className="grid gap-3">
                {data.map((offer) => (
                  <li key={offer.id}>
                    <Price offer={offer} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Loaded>
  );
}

function Saved({ on }: { on: boolean }) {
  return (
    <p role="status" className={on ? 'text-ok font-semibold' : 'sr-only'}>
      {on && t.saved}
    </p>
  );
}

function HowToPay({ instructions }: { instructions: string | null }) {
  const [text, setText] = useState(instructions ?? '');
  const [saved, setSaved] = useState(false);
  const form = useSubmit(async () => {
    await sales.explain(text);
    setSaved(true);
  });
  return (
    <form onSubmit={form.onSubmit} noValidate className={card}>
      <h2 className="text-2xl font-bold">{t.howToPay}</h2>
      <p className="text-muted">{t.howToPayHint}</p>
      {form.message && <Notice>{form.message}</Notice>}
      <TextArea
        label={t.howToPayField}
        rows={4}
        maxLength={1000}
        placeholder={t.howToPayPlaceholder}
        value={text}
        error={form.fields.instructions}
        onChange={(e) => {
          setText(e.target.value);
          setSaved(false);
        }}
      />
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={form.busy}>
          {t.save}
        </Button>
        <Saved on={saved} />
      </div>
    </form>
  );
}

function Price({ offer }: { offer: Offer }) {
  const [price, setPrice] = useState(offer.price ?? '');
  const [listed, setListed] = useState(offer.price === null || offer.listed);
  const [saved, setSaved] = useState(false);
  const form = useSubmit(async () => {
    await sales.price(offer.id, price, listed);
    setSaved(true);
  });
  return (
    <form onSubmit={form.onSubmit} noValidate className={card}>
      <h3 className="text-lg font-bold break-words">{offer.title}</h3>
      {form.message && <Notice>{form.message}</Notice>}
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="w-full max-w-60">
          <Field
            label={t.price}
            aria-label={t.priceOf(offer.title)}
            inputMode="decimal"
            value={price}
            maxLength={8}
            error={form.fields.price}
            onChange={(e) => {
              setPrice(e.target.value);
              setSaved(false);
            }}
          />
        </div>
        <Check
          checked={listed}
          onChange={(e) => {
            setListed(e.target.checked);
            setSaved(false);
          }}
        >
          {t.offered}
        </Check>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Button
          type="submit"
          look="plain"
          disabled={form.busy}
          aria-label={`${t.save}: ${offer.title}`}
        >
          {t.save}
        </Button>
        <Saved on={saved} />
      </div>
    </form>
  );
}
