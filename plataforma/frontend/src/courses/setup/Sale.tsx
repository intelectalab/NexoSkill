import { useContext, useEffect, useRef, useState } from 'react';

import { ApiError, asApiError } from '../../http';
import { inputOf, isPrice, priceOf } from '../../sales/amounts';
import { type CourseOffer, eachPart, money, type ModuleInput, sales } from '../../sales/api';
import { partsOptions } from '../../sales/Products';
import { texts as moduleTexts } from '../../sales/moduleTexts';
import { texts as saleTexts } from '../../sales/texts';
import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { Select } from '../../ui/Select';
import { SavePageContext, useSavePart } from '../../ui/saving';
import { useSubmit } from '../../ui/useSubmit';
import { Options } from './controls';
import { ModuleSale, type Terms } from './ModuleSale';
import { texts } from './texts';

const t = texts.sale;
type Kind = keyof typeof t.kinds;

/** Lo que falta guardar: el precio del curso entero, o lo que se decidió por módulos. */
type Saving = { price: string; parts: number; free: number; create?: boolean } & ModuleInput & {
    mode: CourseOffer['mode'];
    /** Lo que todavía falta escribir, por campo. */
    lacks: Record<string, string>;
  };

/** El precio como se dejó sin guardar la vez anterior. Lo de los módulos lo lee `ModuleSale`. */
export function withDraft(offer: CourseOffer, draft: Partial<Saving>): CourseOffer {
  const { mode, parts = offer.parts, listed = offer.listed, free = offer.free } = draft;
  return mode === 'WHOLE'
    ? { ...offer, mode, parts, listed, free, price: draft.price ?? null }
    : offer;
}

/** Cuánto cuesta y en cuántas veces se paga. El mismo precio que se ve en «Ventas». */
export function Sale({
  offer,
  free,
  onFree,
  onChange,
  onModules,
  onPreview,
}: {
  offer: CourseOffer;
  /** Cualquiera se inscribe sin pagar. */
  free: boolean;
  onFree: (free: boolean) => void;
  onChange: (offer: CourseOffer) => void;
  /** Se crearon o se quitaron módulos: el contenido cambió. */
  onModules?: () => void;
  /** Cómo quedaría lo que se está escribiendo por módulos; null: como está guardado. */
  onPreview?: (offer: CourseOffer | null) => void;
}) {
  /** Los módulos que se acaban de crear, y cómo se vendía antes. */
  const [made, setMade] = useState<{ ids: string[]; back: ModuleInput } | null>(null);
  const [kept, setKept] = useState(0);
  const part = useSavePart<Saving>(
    useContext(SavePageContext),
    'sale',
    async (next) => {
      const { mode, price: cost, parts = 1, listed = false, free = 0, lacks } = next;
      if (lacks) throw new ApiError(422, null, '', lacks);
      if (mode === 'MODULES') {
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
      } else if (cost) await sales.price(offer.id, { price: cost, parts, listed, free });
    },
    { together: true },
  );
  /** Lo que quedó sin guardar la vez anterior y se acaba de recuperar. */
  const [draft] = useState(part.pending);
  const [kind, setKind] = useState<Kind>(
    draft.mode === 'MODULES'
      ? 'modules'
      : // Por módulos se conserva aunque todavía no esté a la venta
        (offer.price === null && draft.mode !== 'WHOLE') ||
          (!offer.listed && (free || offer.mode !== 'MODULES' || !offer.modules))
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
  const [listed, setListed] = useState(
    draft.mode === 'MODULES' ? (draft.listed ?? true) : offer.mode !== 'MODULES' || offer.listed,
  );
  const [round, setRound] = useState(0);
  const [price, setPrice] = useState(offer.price ?? '');
  /** Lo elegido reemplaza a lo anterior: el precio entero y los módulos no se mezclan. */
  const replace = (next: Partial<Saving>) => {
    part.forget();
    part.change(next);
  };
  // Recién configurado por módulos, el precio es el total que calculó el servidor
  const set = (next: Partial<CourseOffer>, cost = price || (offer.price ?? '')) => {
    const whole: CourseOffer = { ...offer, mode: 'WHOLE', ...next };
    onChange(whole);
    const { mode, parts, listed, free } = whole;
    const written = isPrice(cost);
    // Nunca tuvo precio y no se vende: no hay nada que guardar
    if (!written && !listed) return part.forget();
    replace({
      ...{ mode, parts, listed, free },
      ...(written ? { price: priceOf(cost) } : { lacks: { price: t.needsPrice } }),
    });
  };
  const wanted = part.pending.mode === 'MODULES' && !part.pending.lacks ? part.pending : null;
  const [preview, fit] = usePreview(offer.id, wanted as Saving | null, onPreview);
  const fields = { ...fit, ...part.fields };
  const undo = useSubmit(async () => {
    if (made === null) return;
    part.forget();
    const { data, kept: left = 0 } = await sales.build(offer.id, { ...made.back, undo: made.ids });
    setMade(null);
    setKept(left);
    setTerms(null);
    setRound(round + 1);
    onChange(data);
    onModules?.();
  });
  const sell = (next: Terms | null, onSale = listed, lacks: Record<string, string> = {}) => {
    setTerms(next);
    if (!next) return replace({ mode: 'MODULES', listed: onSale, lacks });
    replace({
      ...next,
      mode: 'MODULES',
      listed: onSale,
      paid_certificate: offer.modules?.paid_certificate ?? false,
    });
  };
  const known = isPrice(price) ? priceOf(price) : null;
  // Cómo se vende hoy, hasta que se guarde otra cosa: se dice qué pasará con la condición de pago
  const [today, setToday] = useState(offer.mode);
  const isSaved = !part.saving && part.pending.mode === undefined;
  if (isSaved && today !== offer.mode) setToday(offer.mode);
  const count = offer.modules?.modules.length ?? offer.count ?? 0;
  const turns =
    isSaved || count === 0 || (kind === 'modules') === (today === 'MODULES')
      ? null
      : kind === 'modules'
        ? moduleTexts.setup.adds(count)
        : moduleTexts.setup.drops(count);
  const { modules, ...others } = t.kinds;
  return (
    <>
      <Options
        label={texts.names.sale}
        options={offer.may_modules ? { ...others, modules } : others}
        value={kind}
        onPick={(next: Kind) => {
          if (next === kind) return;
          setKind(next);
          if (free !== (next === 'free')) onFree(next === 'free');
          if (next === 'modules') {
            const saved = inputOf(offer);
            return sell(saved, listed, { initial: moduleTexts.setup.needsAmounts });
          }
          set({
            listed: next === 'one' || next === 'parts',
            parts: next === 'parts' ? Math.max(2, offer.parts) : 1,
          });
        }}
      />
      <p role="status" className={turns ? 'bg-warn-soft text-warn rounded-xl p-4' : 'sr-only'}>
        {turns}
      </p>
      {kind === 'modules' && (
        <>
          <ModuleSale
            key={round}
            offer={offer}
            draft={draft.amounts ? (draft as Saving) : null}
            shown={preview?.data.modules ?? offer.modules}
            fields={fields}
            waiting={wanted !== null && preview === null}
            settled={!part.saving && part.pending.mode === undefined}
            fresh={[...(made?.ids ?? []), ...(preview?.created ?? [])]}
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
            onChange={(next, lacks) => sell(next, listed, lacks)}
          />
          <Check
            checked={listed}
            onChange={(e) => {
              setListed(e.target.checked);
              const now = terms ?? inputOf(offer);
              sell(
                now,
                e.target.checked,
                part.pending.lacks ?? { initial: moduleTexts.setup.needsAmounts },
              );
            }}
          >
            {moduleTexts.setup.listed}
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
        </>
      )}
    </>
  );
}

const PAUSE = 400;
type Preview = { data: CourseOffer; created?: string[] };

/** Cómo quedaría, sin guardarlo: el calendario y el total los calcula el servidor, y son los mismos que verá quien compra. */
function usePreview(
  id: string,
  wanted: Saving | null,
  tell: ((offer: CourseOffer | null) => void) | undefined,
): [Preview | null, Record<string, string>] {
  const asked = wanted === null ? '' : JSON.stringify(wanted);
  const [got, setGot] = useState<{
    asked: string;
    preview: Preview | null;
    fields: Record<string, string>;
  } | null>(null);
  useEffect(() => {
    if (asked === '') return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      sales.preview(id, JSON.parse(asked) as Saving, controller.signal).then(
        (preview) => setGot({ asked, preview, fields: {} }),
        (e: unknown) => {
          if (!controller.signal.aborted)
            setGot({ asked, preview: null, fields: asApiError(e).fields });
        },
      );
    }, PAUSE);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [id, asked]);
  const now = asked !== '' && got?.asked === asked ? got : null;
  const offer = asked === '' ? null : (now?.preview?.data ?? null);
  const latest = useRef(tell);
  useEffect(() => {
    latest.current = tell;
  });
  useEffect(() => latest.current?.(offer), [offer]);
  return [now?.preview ?? null, now?.fields ?? {}];
}
