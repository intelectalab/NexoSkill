import { useState } from 'react';

import { inputOf, isPrice, priceOf } from '../../sales/amounts';
import { type CourseOffer, eachPart, money, type ModuleInput, sales } from '../../sales/api';
import { partsOptions } from '../../sales/Products';
import { texts as moduleTexts } from '../../sales/moduleTexts';
import { texts as saleTexts } from '../../sales/texts';
import { useSay } from '../../template';
import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { Select } from '../../ui/Select';
import { useAutosave } from '../../ui/useAutosave';
import { useSubmit } from '../../ui/useSubmit';
import { Options } from './controls';
import { ModuleSale, type Terms } from './ModuleSale';
import { texts } from './texts';

const t = texts.sale;
type Kind = keyof typeof t.kinds;

/** Lo que se envía: el precio del curso entero, o lo que se decidió por módulos. */
type Saving = { price: string; parts: number; free: number; create?: boolean } & ModuleInput & {
    mode: CourseOffer['mode'];
  };

/** Cuánto cuesta y en cuántas veces se paga. El mismo precio que se ve en «Ventas». */
export function Sale({
  offer,
  free,
  onFree,
  onChange,
  onModules,
}: {
  offer: CourseOffer;
  /** Cualquiera se inscribe sin pagar. */
  free: boolean;
  onFree: (free: boolean) => void;
  onChange: (offer: CourseOffer) => void;
  /** Se crearon o se quitaron módulos: el contenido cambió. */
  onModules?: () => void;
}) {
  const say = useSay();
  const [kind, setKind] = useState<Kind>(
    // Por módulos se conserva aunque todavía no esté a la venta
    offer.price === null || (!offer.listed && (free || offer.mode !== 'MODULES' || !offer.modules))
      ? free
        ? 'free'
        : 'none'
      : offer.mode === 'MODULES'
        ? 'modules'
        : offer.parts > 1
          ? 'parts'
          : 'one',
  );
  const [terms, setTerms] = useState<Terms | null>(null);
  const [listed, setListed] = useState(offer.mode !== 'MODULES' || offer.listed);
  /** Los módulos que se acaban de crear, y cómo se vendía antes. */
  const [made, setMade] = useState<{ ids: string[]; back: ModuleInput } | null>(null);
  const [kept, setKept] = useState(0);
  const [round, setRound] = useState(0);
  const [price, setPrice] = useState(offer.price ?? '');
  const { change, flush, fields, message, state } = useAutosave<Saving>(
    async (next) => {
      const { mode, price: cost, parts = 1, listed = false, free = 0, featured = false } = next;
      if (mode === 'MODULES') {
        // El calendario y el total los devuelve el servidor: son los mismos que verá quien compra
        const { data, created = [] } = await sales.build(offer.id, next as Saving);
        if (created.length > 0) {
          const all = next as Saving;
          const back = inputOf(offer) ?? { ...all, amounts: all.amounts.slice(0, offer.suggested) };
          setKept(0);
          setMade((was) => ({
            ids: [...(was?.ids ?? []), ...created],
            back: was?.back ?? { ...back, listed },
          }));
          onModules?.();
        }
        onChange(data);
      } else if (cost) await sales.price(offer.id, { price: cost, parts, listed, free, featured });
    },
    { together: true },
  );
  const set = (next: Partial<CourseOffer>, cost = price) => {
    const whole: CourseOffer = { ...offer, mode: 'WHOLE', ...next };
    onChange(whole);
    if (!isPrice(cost)) return;
    const { mode, parts, listed, free, featured } = whole;
    change({ mode, parts, listed, free, featured, price: priceOf(cost) });
  };
  const undo = useSubmit(async () => {
    if (made === null) return;
    await flush();
    const { data, kept: left = 0 } = await sales.build(offer.id, { ...made.back, undo: made.ids });
    setMade(null);
    setKept(left);
    setTerms(null);
    setRound(round + 1);
    onChange(data);
    onModules?.();
  });
  const sell = (next: Terms | null, featured = offer.featured, onSale = listed) => {
    setTerms(next);
    if (next)
      change({
        ...next,
        mode: 'MODULES',
        listed: onSale,
        featured: featured && onSale,
        paid_certificate: offer.modules?.paid_certificate ?? false,
      });
  };
  const known = isPrice(price) ? priceOf(price) : null;
  const { modules, ...others } = t.kinds;
  return (
    <>
      <Options
        label={texts.names.sale}
        options={offer.may_modules ? { ...others, modules } : others}
        value={kind}
        onPick={(next: Kind) => {
          setKind(next);
          if (free !== (next === 'free')) onFree(next === 'free');
          if (next === 'modules') {
            const saved = inputOf(offer);
            if (saved) sell(saved);
            return;
          }
          set({
            listed: next === 'one' || next === 'parts',
            parts: next === 'parts' ? Math.max(2, offer.parts) : 1,
            ...(next === 'none' || next === 'free' ? { featured: false } : {}),
          });
        }}
      />
      {message && <Notice>{message}</Notice>}
      {kind === 'modules' && (
        <>
          <ModuleSale
            key={round}
            offer={offer}
            fields={fields}
            saving={state === 'saving'}
            fresh={made?.ids ?? []}
            news={
              <>
                {made && (
                  <div
                    role="status"
                    className="bg-ok-soft text-ok flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl p-4 font-semibold"
                  >
                    {moduleTexts.setup.created(made.ids.length)}
                    <Button look="plain" onClick={undo.run} disabled={undo.busy}>
                      {moduleTexts.setup.undo}
                    </Button>
                  </div>
                )}
                {(Object.values(undo.fields)[0] ?? undo.message) ? (
                  <Notice>{Object.values(undo.fields)[0] ?? undo.message}</Notice>
                ) : null}
                {kept > 0 && <p role="status">{moduleTexts.setup.kept(kept)}</p>}
              </>
            }
            onChange={(next) => sell(next)}
          />
          <Check
            checked={listed}
            onChange={(e) => {
              setListed(e.target.checked);
              const now = terms ?? inputOf(offer);
              if (now) sell(now, offer.featured, e.target.checked);
            }}
          >
            {moduleTexts.setup.listed}
          </Check>
          <Check
            checked={offer.featured}
            disabled={!listed}
            onChange={(e) => {
              onChange({ ...offer, featured: e.target.checked });
              const now = terms ?? inputOf(offer);
              if (now) sell(now, e.target.checked);
            }}
          >
            {say(saleTexts.featured)}
          </Check>
        </>
      )}
      {(kind === 'one' || kind === 'parts') && (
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
