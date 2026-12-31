import { useState } from 'react';

import { card } from '../participation/common';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { money, type Offer, type Offers, type Overdue, sales } from './api';
import { texts as moduleTexts } from './moduleTexts';
import { Online } from './Online';
import { partsOptions } from './Products';
import { RaisePrices } from './RaisePrices';
import { texts as t } from './texts';

/** Cómo le pagan a la institución y cuánto cuesta cada curso. */
export function Prices() {
  const say = useSay();
  const [raising, setRaising] = useState(false);
  const [version, setVersion] = useState(0);
  const [offers, error] = useLoad(sales.offers, `offers/${String(version)}`);
  return (
    <Loaded value={offers} error={error}>
      {({ data, instructions, overdue, may_pause, categories }) => (
        <div className="grid gap-8">
          {raising && (
            <RaisePrices
              offers={data}
              categories={categories ?? []}
              onDone={() => {
                setRaising(false);
                setVersion((n) => n + 1);
              }}
              onClose={() => setRaising(false)}
            />
          )}
          <div className="grid items-start gap-5 xl:grid-cols-2">
            <HowToPay instructions={instructions} />
            <Online />
          </div>
          <section className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl font-bold">{say(t.coursePrices)}</h2>
              {data.filter((one) => one.price !== null).length > 1 && (
                <Button look="plain" onClick={() => setRaising(true)}>
                  {t.raise}
                </Button>
              )}
            </div>
            <p className="text-muted">{say(t.coursePricesHint)}</p>
            <p className="text-muted">{t.freeHint}</p>
            {data.length === 0 ? (
              <p className="text-lg">{say(t.noCourses)}</p>
            ) : (
              <ul className="grid items-start gap-4 xl:grid-cols-2 2xl:grid-cols-3">
                {data.map((offer) => (
                  // Con otro precio, su formulario empieza de nuevo
                  <li key={`${offer.id}/${String(offer.price)}`}>
                    {offer.modules ? (
                      <ByModules offer={offer} plan={offer.modules} />
                    ) : (
                      <Price offer={offer} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <WhenLate overdue={overdue} mayPause={may_pause} />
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

export function HowToPay({ instructions }: { instructions: string | null }) {
  const [text, setText] = useState(instructions ?? '');
  const [saved, setSaved] = useState(false);
  const form = useSubmit(async () => {
    await sales.explain(text);
    setSaved(true);
  });
  return (
    <form onSubmit={form.onSubmit} noValidate className={card}>
      <h2 className="text-2xl font-bold">{t.howToPay}</h2>
      <p className="text-muted">{t.howToPayHint()}</p>
      {form.message && <Notice>{form.message}</Notice>}
      <TextArea
        label={t.howToPayField}
        rows={4}
        maxLength={1000}
        placeholder={t.howToPayPlaceholder()}
        value={text}
        error={form.fields.instructions}
        onChange={(e) => {
          setText(e.target.value);
          setSaved(false);
        }}
      />
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={form.busy} aria-label={`${t.save}: ${t.howToPay}`}>
          {t.save}
        </Button>
        <Saved on={saved} />
      </div>
    </form>
  );
}

/** Qué se corta, si algo se corta, cuando vence una cuota. */
function WhenLate({ overdue, mayPause }: { overdue: Overdue; mayPause: boolean }) {
  const [chosen, setChosen] = useState<Overdue>(overdue);
  const [saved, setSaved] = useState(false);
  const form = useSubmit(async () => {
    const next: Offers = await sales.overdue(chosen);
    setChosen(next.overdue);
    setSaved(true);
  });
  if (!mayPause)
    return (
      <section className="grid gap-2">
        <h2 className="text-2xl font-bold">{t.overdue}</h2>
        <p>{t.overdueNever}</p>
      </section>
    );
  return (
    <form onSubmit={form.onSubmit} noValidate className={card}>
      <h2 className="text-2xl font-bold">{t.overdue}</h2>
      <p className="text-muted">{t.overdueHint}</p>
      {form.message && <Notice>{form.message}</Notice>}
      <fieldset className="grid gap-1">
        <legend className="sr-only">{t.overdue}</legend>
        {(Object.keys(t.overdueOptions) as Overdue[]).map((option) => (
          <label key={option} className="flex min-h-11 items-center gap-3">
            <input
              type="radio"
              name="overdue"
              className="accent-brand size-6 shrink-0"
              checked={chosen === option}
              onChange={() => {
                setChosen(option);
                setSaved(false);
              }}
            />
            <span>{t.overdueOptions[option]}</span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={form.busy} aria-label={`${t.save}: ${t.overdue}`}>
          {t.save}
        </Button>
        <Saved on={saved} />
      </div>
    </form>
  );
}

/** Se configura en los ajustes del curso, donde están sus módulos. */
function ByModules({ offer, plan }: { offer: Offer; plan: NonNullable<Offer['modules']> }) {
  return (
    <div className={card}>
      <h3 className="text-lg font-bold break-words">{offer.title}</h3>
      <p>
        {moduleTexts.register.hows.modules}:{' '}
        {moduleTexts.about(money(plan.initial), plan.calendar.length - 1, money(plan.total))}.
      </p>
      {!plan.ready && <Notice>{moduleTexts.prices.unready}</Notice>}
      {!offer.listed && <p>{t.notListed}</p>}
      <WithoutOrder offer={offer} />
      <Link
        to={`/cursos/${offer.id}/ajustes`}
        aria-label={`${moduleTexts.prices.change}: ${offer.title}`}
        className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold"
      >
        {moduleTexts.prices.change}
      </Link>
    </div>
  );
}

/** Quienes están en el curso sin haberlo comprado: lo que falta para cuadrar la caja. */
function WithoutOrder({ offer }: { offer: Offer }) {
  const say = useSay();
  const { without_order = 0 } = offer;
  if (without_order === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-3">
      {say(t.withoutOrder(without_order))}
      <Link
        to={`/cursos/${offer.id}/participantes`}
        aria-label={`${t.seeWho}: ${offer.title}`}
        className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
      >
        {t.seeWho}
      </Link>
    </p>
  );
}

function Price({ offer }: { offer: Offer }) {
  const [price, setPrice] = useState(offer.price ?? '');
  const [parts, setParts] = useState(offer.parts);
  const [free, setFree] = useState(Math.min(offer.free, Math.max(0, offer.sections - 1)));
  const [listed, setListed] = useState(offer.price === null || offer.listed);
  const [shows, setShows] = useState(offer.public ?? false);
  const [featured, setFeatured] = useState(offer.featured ?? false);
  const [saved, setSaved] = useState(false);
  const form = useSubmit(async () => {
    await sales.price(offer.id, { price, parts, listed, free, public: shows, featured });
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
            maxLength={11}
            error={form.fields.price}
            onChange={(e) => {
              setPrice(e.target.value);
              setSaved(false);
            }}
          />
        </div>
        <Select
          label={t.maxParts}
          aria-label={`${t.maxParts}: ${offer.title}`}
          options={partsOptions}
          value={parts}
          error={form.fields.parts}
          onChange={(e) => {
            setParts(Number(e.target.value));
            setSaved(false);
          }}
        />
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
      <Check
        checked={shows}
        onChange={(e) => {
          setShows(e.target.checked);
          setSaved(false);
        }}
      >
        {t.public}
      </Check>
      {shows && (
        <Check
          checked={featured}
          onChange={(e) => {
            setFeatured(e.target.checked);
            setSaved(false);
          }}
        >
          {t.featured}
        </Check>
      )}
      {offer.sections > 1 ? (
        <div className="justify-self-start">
          <Select
            label={t.free}
            aria-label={`${t.free}: ${offer.title}`}
            options={Object.fromEntries(
              Array.from({ length: Math.min(4, offer.sections) }, (_, n) => [n, t.freeOption(n)]),
            )}
            value={free}
            error={form.fields.free}
            onChange={(e) => {
              setFree(Number(e.target.value));
              setSaved(false);
            }}
          />
        </div>
      ) : (
        <p className="text-muted">{t.freeNeeds}</p>
      )}
      {offer.trying > 0 && <p>{t.trying(offer.trying)}</p>}
      <WithoutOrder offer={offer} />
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
