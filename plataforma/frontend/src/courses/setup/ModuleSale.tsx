import { type ReactNode, useState } from 'react';

import { isPrice, priceOf, short } from '../../sales/amounts';
import {
  type Buyers,
  type CourseOffer,
  type Every,
  type FirstPart,
  money,
  type ModuleInput,
} from '../../sales/api';
import { texts } from '../../sales/moduleTexts';
import { PlanTable } from '../../sales/PlanTable';
import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { Select } from '../../ui/Select';
import { NumberField, Pair } from './controls';

const t = texts.setup;
const MOST = 11;

export type Terms = Omit<ModuleInput, 'listed' | 'paid_certificate'> & {
  /** A cada cuota que se quede sin nada que abrir se le crea un módulo vacío. */
  create?: true;
};

/** Vender por módulos: el pago inicial, las cuotas y qué abre cada una. Con todo escrito, se guarda solo. */
export function ModuleSale({
  offer,
  fields,
  saving,
  fresh,
  news,
  onChange,
}: {
  offer: CourseOffer;
  fields: Record<string, string>;
  saving: boolean;
  /** Los módulos que se acaban de crear. */
  fresh: string[];
  /** Lo que se dice encima de la tabla: qué se creó, y cómo deshacerlo. */
  news: ReactNode;
  /** Null: todavía falta escribir algo. */
  onChange: (terms: Terms | null) => void;
}) {
  const saved = offer.modules;
  const [count, setCount] = useState(String(saved?.parts.length ?? offer.suggested));
  const [initial, setInitial] = useState(short(saved?.initial ?? ''));
  // Siempre hay once: quitar una cuota y volver a ponerla no borra lo escrito
  const [amounts, setAmounts] = useState(() =>
    Array.from({ length: MOST }, (_, i) => short(saved?.parts[i] ?? saved?.parts.at(-1) ?? '')),
  );
  const [differs, setDiffers] = useState(new Set(saved?.parts).size > 1);
  const [fixed, setFixed] = useState(saved?.due_day != null);
  const [every, setEvery] = useState(String(saved?.every ?? 1));
  const [dueDay, setDueDay] = useState(String(saved?.due_day ?? 1));
  const [discount, setDiscount] = useState(String(saved?.full_discount ?? 0));
  const [rest, setRest] = useState({
    first_part: saved?.first_part ?? ('SAME_DAY' as FirstPart),
    first_part_on: saved?.first_part_on ?? '',
    initial_opens_first: saved?.initial_opens_first ?? false,
    every_unit: saved?.every_unit ?? ('MONTH' as Every),
    may_advance: saved?.may_advance ?? true,
    samples: saved?.modules.filter((m) => m.free).map((m) => m.id) ?? [],
    in_order: saved?.in_order ?? false,
    opens_unpaid: saved?.opens_unpaid ?? false,
    sells_to: offer.sells_to,
    opens: saved && !saved.auto ? opensOf(saved.modules) : null,
  });
  // Con cada respuesta, qué abre cada pago es lo que quedó guardado: puede traer módulos nuevos
  const [seen, setSeen] = useState(saved);
  if (saved !== seen && !saving) {
    setSeen(saved);
    if (saved && rest.opens) setRest({ ...rest, opens: opensOf(saved.modules) });
  }
  const whole = (text: string, from: number, to: number) =>
    /^\d+$/.test(text) && Number(text) >= from && Number(text) <= to ? Number(text) : null;

  /** Lo que se escribe pasa por aquí: se guarda si ya está completo. */
  const tell = (next: {
    count?: string;
    initial?: string;
    amounts?: string[];
    differs?: boolean;
    fixed?: boolean;
    dueDay?: string;
    every?: string;
    discount?: string;
    rest?: Partial<typeof rest>;
    fill?: boolean;
  }) => {
    const n = whole(next.count ?? count, 1, MOST);
    const first = next.initial ?? initial;
    const written = next.amounts ?? amounts;
    const all = { ...rest, ...next.rest };
    const own = next.differs ?? differs;
    const parts = Array.from({ length: n ?? 0 }, (_, i) => written[own ? i : 0] ?? '');
    const often = whole(next.every ?? every, 1, 31);
    const day =
      (next.fixed ?? fixed) && all.every_unit === 'MONTH'
        ? whole(next.dueDay ?? dueDay, 1, 31)
        : undefined;
    const less = whole((next.discount ?? discount) || '0', 0, 90);
    const { opens } = all;
    // Pide más módulos de los que había: se crean en el acto. Elegir a mano qué abre cada pago no crea nada
    const grows =
      next.fill === true ||
      saved === null ||
      (n ?? 0) > saved.parts.length ||
      (all.initial_opens_first && !saved.initial_opens_first);
    onChange(
      n === null ||
        !isPrice(first) ||
        !parts.every(isPrice) ||
        day === null ||
        often === null ||
        less === null ||
        (all.first_part === 'DATE' && all.first_part_on === '')
        ? null
        : {
            ...all,
            ...(grows ? { create: true } : {}),
            initial: priceOf(first),
            amounts: parts.map(priceOf),
            first_part_on: all.first_part === 'DATE' ? all.first_part_on : null,
            due_day: day ?? null,
            every: often,
            full_discount: less,
            opens:
              opens &&
              Object.fromEntries(
                Object.entries(opens).map(([id, part]) => [
                  id,
                  part !== null && part > n ? null : part,
                ]),
              ),
          },
    );
  };
  const set = (next: Partial<typeof rest>) => {
    setRest({ ...rest, ...next });
    tell({ rest: next });
  };
  const n = whole(count, 1, MOST) ?? 0;
  const write = (i: number, text: string) => {
    const next = amounts.map((a, k) => ((differs ? k === i : true) ? text : a));
    setAmounts(next);
    tell({ amounts: next });
  };
  const amountField = (i: number, label: string) => (
    <Field
      key={i}
      label={label}
      inputMode="decimal"
      maxLength={9}
      value={amounts[i] ?? ''}
      onChange={(e) => write(i, e.target.value)}
      error={fields[`amounts.${String(i)}`] ?? (i === 0 ? fields.amounts : undefined)}
    />
  );
  const complete =
    isPrice(initial) &&
    n > 0 &&
    Array.from({ length: n }, (_, i) => amounts[differs ? i : 0] ?? '').every(isPrice);

  return (
    <>
      <div className="grid items-start gap-5 sm:grid-cols-3">
        <Field
          label={t.first}
          inputMode="decimal"
          maxLength={9}
          value={initial}
          onChange={(e) => {
            setInitial(e.target.value);
            tell({ initial: e.target.value });
          }}
          error={fields.initial}
        />
        <NumberField
          label={t.count}
          min={1}
          max={MOST}
          value={count}
          onChange={(text) => {
            setCount(text);
            tell({ count: text });
          }}
          error={n === 0 && count !== '' ? t.countHint : undefined}
        />
        {!differs && amountField(0, t.each)}
      </div>
      {differs && (
        <div className="grid grid-cols-2 items-start gap-5 sm:grid-cols-3">
          {Array.from({ length: n }, (_, i) => amountField(i, t.eachOf(i + 1)))}
        </div>
      )}
      {n > 1 && (
        <Check
          checked={differs}
          onChange={(e) => {
            setDiffers(e.target.checked);
            tell({ differs: e.target.checked });
          }}
        >
          {t.different}
        </Check>
      )}
      <Select
        label={t.firstPart}
        options={t.firstParts(whole(every, 1, 31) ?? 1, rest.every_unit)}
        value={rest.first_part}
        onChange={(e) => set({ first_part: e.target.value as FirstPart })}
        error={fields.first_part}
      />
      {rest.first_part === 'DATE' && (
        <Field
          label={t.firstOn}
          type="date"
          value={rest.first_part_on}
          onChange={(e) => set({ first_part_on: e.target.value })}
          error={fields.first_part_on}
        />
      )}
      {rest.opens === null && (
        <Select
          label={t.initialOpens}
          options={t.initialOptions}
          value={rest.initial_opens_first ? 'yes' : 'no'}
          onChange={(e) => set({ initial_opens_first: e.target.value === 'yes' })}
        />
      )}
      {fields.opens && (
        <div className="grid justify-items-start gap-3">
          <Notice>{fields.opens}</Notice>
          <Button look="plain" onClick={() => tell({ fill: true })}>
            {t.fill}
          </Button>
        </div>
      )}
      {complete && saved && (
        <Warnings
          terms={saved}
          onFill={fields.opens ? undefined : () => tell({ fill: true })}
          onOpenFirst={rest.opens === null ? () => set({ initial_opens_first: true }) : undefined}
        />
      )}
      {news}
      <section aria-label={texts.buyer} className="border-line grid gap-3 rounded-xl border p-4">
        <h3 className="font-bold">{texts.buyer}</h3>
        {!complete ? (
          <p className="text-muted">{t.write}</p>
        ) : saved === null ? (
          <p className="text-muted">{t.waiting}</p>
        ) : (
          <div aria-busy={saving} className={saving ? 'opacity-60' : ''}>
            <PlanTable parts={named(saved, fresh)} total={saved.total} checks />
            {saved.full_discount > 0 && <p>{t.full(money(saved.full))}</p>}
          </div>
        )}
      </section>
      <Pair>
        <NumberField
          label={t.discount}
          min={0}
          max={90}
          value={discount}
          onChange={(text) => {
            setDiscount(text);
            tell({ discount: text });
          }}
          error={fields.full_discount}
        />
        <Select
          label={t.sellsTo}
          options={t.buyers}
          value={rest.sells_to}
          onChange={(e) => set({ sells_to: e.target.value as Buyers })}
        />
      </Pair>
      <Select
        label={t.late}
        options={t.lates}
        value={rest.opens_unpaid ? 'open' : 'wait'}
        onChange={(e) => set({ opens_unpaid: e.target.value === 'open' })}
      />
      <details className="border-line rounded-xl border px-4">
        <summary className="min-h-12 cursor-pointer content-center font-semibold">{t.more}</summary>
        <div className="grid gap-5 pt-2 pb-4">
          <Select
            label={t.due}
            options={t.dues}
            value={rest.every_unit !== 'MONTH' ? rest.every_unit : fixed ? 'fixed' : 'same'}
            onChange={(e) => {
              const next = e.target.value;
              const every_unit = next === 'WEEK' || next === 'DAY' ? next : 'MONTH';
              // «Cada 15 días» no pasa a «cada 15 meses»
              const often = every_unit === rest.every_unit ? every : '1';
              setFixed(next === 'fixed');
              setEvery(often);
              setRest({ ...rest, every_unit });
              tell({ fixed: next === 'fixed', every: often, rest: { every_unit } });
            }}
          />
          <NumberField
            label={t.every(rest.every_unit)}
            hint={t.everyHint}
            min={1}
            max={31}
            value={every}
            onChange={(text) => {
              setEvery(text);
              tell({ every: text });
            }}
            error={fields.every}
          />
          {fixed && rest.every_unit === 'MONTH' && (
            <NumberField
              label={t.dueDay}
              hint={t.dueDayHint}
              min={1}
              max={31}
              value={dueDay}
              onChange={(text) => {
                setDueDay(text);
                tell({ dueDay: text });
              }}
              error={fields.due_day}
            />
          )}
          <Select
            label={t.toOpen}
            options={t.toOpens}
            value={rest.in_order ? 'order' : 'pay'}
            onChange={(e) => set({ in_order: e.target.value === 'order' })}
          />
          <Check
            hint={t.advanceHint}
            checked={rest.may_advance}
            onChange={(e) => set({ may_advance: e.target.checked })}
          >
            {t.advance}
          </Check>
          {saved && saved.modules.length > 0 && (
            <fieldset className="grid gap-4">
              <legend className="mb-2 font-bold">{t.which}</legend>
              <Pair>
                {saved.modules.map(({ id, title, part }) => {
                  const own = rest.opens?.[id];
                  const at = rest.opens === null || own === undefined ? part : own;
                  return (
                    <Select
                      key={id}
                      label={t.whichOf(title)}
                      options={Object.fromEntries([
                        ['none', t.none],
                        ['free', t.sample],
                        ...Array.from({ length: n + 1 }, (_, p) => [
                          `p${String(p)}`,
                          texts.partName(p),
                        ]),
                      ])}
                      value={
                        rest.samples.includes(id)
                          ? 'free'
                          : at === null || at > n
                            ? 'none'
                            : `p${String(at)}`
                      }
                      onChange={(e) => {
                        const next = e.target.value;
                        set({
                          samples:
                            next === 'free'
                              ? [...rest.samples, id]
                              : rest.samples.filter((other) => other !== id),
                          opens: {
                            ...(rest.opens ?? opensOf(saved.modules)),
                            [id]:
                              next === 'none' ? null : next === 'free' ? 0 : Number(next.slice(1)),
                          },
                        });
                      }}
                    />
                  );
                })}
              </Pair>
              {rest.opens !== null && (
                <Button
                  look="plain"
                  className="justify-self-start"
                  onClick={() => set({ opens: null, samples: [] })}
                >
                  {t.again}
                </Button>
              )}
              {fields.modules && <p className="text-bad font-semibold">{fields.modules}</p>}
            </fieldset>
          )}
        </div>
      </details>
      <p className="text-muted">{t.sold}</p>
    </>
  );
}

const opensOf = (modules: { id: string; part: number | null }[]) =>
  Object.fromEntries(modules.map((m) => [m.id, m.part]));

/** El calendario, con «(nuevo)» en los módulos que se acaban de crear. */
const named = ({ calendar, modules }: NonNullable<CourseOffer['modules']>, fresh: string[]) =>
  calendar.map((part) => ({
    ...part,
    opens: modules
      .filter((m) => m.part === part.part)
      .map((m) => (fresh.includes(m.id) ? t.isNew(m.title) : m.title)),
  }));

/** Lo que conviene mirar. */
function Warnings({
  terms,
  onFill,
  onOpenFirst,
}: {
  terms: NonNullable<CourseOffer['modules']>;
  onFill: (() => void) | undefined;
  onOpenFirst: (() => void) | undefined;
}) {
  const { modules, calendar, first_part, auto, initial_opens_first } = terms;
  // Con la primera cuota después, el pago inicial tiene que dar algo más que la bienvenida
  const idle =
    first_part !== 'SAME_DAY' &&
    modules.length > 1 &&
    (auto ? !initial_opens_first : modules.every((m, i) => m.part !== 0 || i === 0));
  const empty = calendar.filter((p) => p.part > 0 && p.opens.length === 0);
  const said = [
    ...modules.filter((m) => m.part === null).map((m) => t.unopened(m.title)),
    ...empty.map((p) => t.empty(p.part)),
  ];
  if (!idle && said.length === 0) return null;
  return (
    <div
      role="status"
      className="bg-warn-soft text-warn grid justify-items-start gap-2 rounded-xl p-4"
    >
      {idle && (
        <p>
          <b>{t.check}</b> {t.idle}
        </p>
      )}
      {idle && onOpenFirst && (
        <Button look="plain" onClick={onOpenFirst}>
          {t.idleYes}
        </Button>
      )}
      {said.map((line, i) => (
        <p key={line}>
          {i === 0 && !idle && <b>{t.check} </b>}
          {line}
        </p>
      ))}
      {empty.length > 0 && onFill && (
        <Button look="plain" onClick={onFill}>
          {t.fill}
        </Button>
      )}
    </div>
  );
}
