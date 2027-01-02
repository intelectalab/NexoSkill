import { Cancel } from '../ui/Cancel';
import { Check as CheckMark, Minus } from 'lucide-react';
import { PageNote, PageTitle } from '../ui/PageTitle';
import { useState } from 'react';

import { amount } from '../billing/texts';
import { dayOf } from '../dates';
import { soles } from '../leads/look';
import { Tag } from '../participation/common';
import { useOpening } from '../router';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Plan, type PlanInput, type PlanKey, type PlanList, plansApi } from './plansApi';
import { plansTexts } from './plansTexts';

const t = plansTexts.plans;
const cell = 'border-line border-t p-3 text-center';
/** Lo que la lista de precios ofrece sin límite. La cuenta personal de un docente no está en esa lista. */
const PROMISED = ['TEACHERS', 'COURSES', 'QUESTIONS'];
const sum = (of: Record<string, number>) => Object.values(of).reduce((a, b) => a + b, 0);

/** Los planes que se venden: precio, límites y cuánto se usan. */
export function Plans({ edits }: { edits: boolean }) {
  const [data, error, setData] = useLoad(plansApi.all, 'plans');
  const [open, setOpen] = useState<{ what: 'edit' | 'announce'; plan: Plan | null } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const close = () => setOpen(null);
  useOpening(edits && data !== null, () => setOpen({ what: 'edit', plan: null }));
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-1">
          <PageTitle>{t.title}</PageTitle>
          <PageNote>{t.about}</PageNote>
        </div>
        {edits && (
          <Button disabled={!data} onClick={() => setOpen({ what: 'edit', plan: null })}>
            {t.add}
          </Button>
        )}
      </header>
      {said && (
        <p role="status" className="bg-ok-soft rounded-xl p-4">
          {said}
        </p>
      )}
      <Loaded value={data} error={error}>
        {(list) => (
          <>
            <Grid list={list} edits={edits} onOpen={(what, plan) => setOpen({ what, plan })} />
            {edits && list.student_margin !== undefined && (
              <Margin
                percent={list.student_margin}
                onSaved={(next) => {
                  setData(next);
                  setSaid(t.marginSaved);
                }}
              />
            )}
            {open?.what === 'edit' && (
              <PlanForm
                plan={open.plan}
                keys={list.keys}
                onSaved={(next) => {
                  setData(next);
                  close();
                }}
                onClose={close}
              />
            )}
            {open?.what === 'announce' && open.plan && (
              <Announce
                plan={open.plan}
                days={list.notice_days}
                onSent={(n) => {
                  setSaid(t.told(n));
                  close();
                }}
                onClose={close}
              />
            )}
          </>
        )}
      </Loaded>
    </section>
  );
}

function Grid({
  list: { plans, keys },
  edits,
  onOpen,
}: {
  list: PlanList;
  edits: boolean;
  onOpen: (what: 'edit' | 'announce', plan: Plan) => void;
}) {
  const row = (name: string, of: (plan: Plan) => React.ReactNode) => (
    <tr key={name}>
      <th
        scope="row"
        className="border-line bg-surface sticky left-0 border-t p-3 text-left font-normal"
      >
        <span className="block max-sm:w-28 max-sm:whitespace-normal">{name}</span>
      </th>
      {plans.map((plan) => (
        <td key={plan.id} className={`${cell} tabular-nums`}>
          {of(plan)}
        </td>
      ))}
    </tr>
  );
  const value = (plan: Plan, { key, kind }: PlanKey) => {
    const limit = plan.limits[key] ?? null;
    if (kind !== 'FEATURE') return amount(key, limit);
    const on = limit !== 0;
    const Icon = on ? CheckMark : Minus;
    return (
      <>
        <Icon
          aria-hidden="true"
          strokeWidth={3}
          className={`mx-auto size-5 ${on ? 'text-ok' : 'text-muted'}`}
        />
        <span className="sr-only">{on ? t.yes : t.no}</span>
      </>
    );
  };
  return (
    <div
      className="border-line bg-surface relative overflow-x-auto rounded-2xl border"
      role="region"
      aria-label={t.title}
      tabIndex={0}
    >
      <table className="w-full min-w-max">
        <thead>
          <tr>
            <th
              scope="col"
              className="bg-surface text-muted sticky left-0 p-3 text-left align-bottom"
            >
              {t.what}
            </th>
            {plans.map((plan) => (
              <th key={plan.id} scope="col" className="min-w-40 p-3 align-top font-normal">
                <span className="grid justify-items-center gap-1.5">
                  <strong className="text-lg">{plan.name}</strong>
                  <span>
                    {plan.trial_days === null
                      ? soles(String(plan.price_month))
                      : t.trial(plan.trial_days)}
                  </span>
                  {plan.audience === 'TEACHER' && <span className="text-muted">{t.teacher}</span>}
                  <Tag ok={plan.active && plan.public} warn={!plan.active}>
                    {!plan.active ? t.off : plan.public ? t.offered : t.hidden}
                  </Tag>
                  {edits && (
                    <span className="grid">
                      <button
                        type="button"
                        aria-label={t.editOne(plan.name)}
                        className="text-brand-ink min-h-11 font-semibold underline"
                        onClick={() => onOpen('edit', plan)}
                      >
                        {t.edit}
                      </button>
                      {plan.use.accounts > 0 && (
                        <button
                          type="button"
                          aria-label={t.announceOne(plan.name)}
                          className="text-brand-ink min-h-11 font-semibold underline"
                          onClick={() => onOpen('announce', plan)}
                        >
                          {t.announce}
                        </button>
                      )}
                    </span>
                  )}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {row(t.year, (p) => (p.price_year === null ? '—' : soles(String(p.price_year))))}
          {keys.map((key) => row(key.name, (plan) => value(plan, key)))}
        </tbody>
        <tbody className="bg-soft">
          {row(t.accounts, (p) => p.use.accounts)}
          {row(t.storage, (p) => amount('STORAGE_MB', p.use.storage_mb))}
          {row(t.costStorage, (p) =>
            p.use.storage_usd === null ? '—' : p.use.storage_usd.toFixed(2),
          )}
          {row(t.costAi, (p) => p.use.ai_usd.toFixed(2))}
          {row(t.paid, (p) => (p.trial_days === null ? '—' : p.use.paid))}
          {row(t.near, (p) => sum(p.use.near))}
          {row(t.full, (p) => sum(p.use.full))}
        </tbody>
      </table>
    </div>
  );
}

/** Lo que se escribe, como texto: el espacio en GB y vacío si no hay límite. */
const written = (key: string, value: number | null) =>
  value === null ? '' : String(key === 'STORAGE_MB' ? value / 1024 : value);
export const readLimit = (key: string, text: string) =>
  text.trim() === '' ? null : Math.round(Number(text) * (key === 'STORAGE_MB' ? 1024 : 1));

function Margin({ percent, onSaved }: { percent: number; onSaved: (next: PlanList) => void }) {
  const [value, setValue] = useState(String(percent));
  const form = useSubmit(async () => onSaved(await plansApi.margin(value)));
  return (
    <form onSubmit={form.onSubmit} noValidate className="grid max-w-xl gap-3">
      {form.message && <Notice>{form.message}</Notice>}
      <Field
        label={t.margin}
        hint={t.marginHint}
        type="number"
        min={0}
        max={200}
        value={value}
        error={form.fields.percent}
        onChange={(e) => setValue(e.target.value)}
        suffix={
          <Button type="submit" look="plain" disabled={form.busy || value === String(percent)}>
            {plansTexts.save}
          </Button>
        }
      />
    </form>
  );
}

function PlanForm({
  plan,
  keys,
  onSaved,
  onClose,
}: {
  plan: Plan | null;
  keys: PlanKey[];
  onSaved: (next: PlanList) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Omit<PlanInput, 'limits'>>({
    name: plan?.name ?? '',
    price_month: plan?.price_month ?? '',
    price_year: plan?.price_year ?? '',
    public: plan?.public ?? false,
    active: plan?.active ?? true,
  });
  const [limits, setLimits] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      keys.map(({ key, kind }) => [
        key,
        kind === 'FEATURE'
          ? plan?.limits[key] === 0 || !plan
            ? '0'
            : ''
          : written(key, plan?.limits[key] ?? null),
      ]),
    ),
  );
  const form = useSubmit(async () => {
    onSaved(
      await plansApi.save(plan?.id ?? null, {
        ...draft,
        price_year: draft.price_year === '' ? null : draft.price_year,
        limits: Object.fromEntries(
          Object.entries(limits).map(([key, text]) => [key, readLimit(key, text)]),
        ),
      }),
    );
  });
  const put = (next: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...next }));
  const limit = (key: string, text: string) => setLimits((now) => ({ ...now, [key]: text }));
  const broken =
    plan?.audience === 'TEACHER'
      ? []
      : keys.filter(({ key }) => PROMISED.includes(key) && limits[key]?.trim());
  return (
    <Dialog title={plan ? t.editOne(plan.name) : t.add} size="wide" onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-5">
        {plan && <p>{t.keeps}</p>}
        {form.message && <Notice>{form.message}</Notice>}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field
            label={t.name}
            value={draft.name}
            maxLength={60}
            error={form.fields.name}
            onChange={(e) => put({ name: e.target.value })}
          />
          <Field
            label={t.priceMonth}
            type="number"
            min={0}
            value={draft.price_month}
            error={form.fields.price_month}
            onChange={(e) => put({ price_month: e.target.value })}
          />
          <Field
            label={t.priceYear}
            type="number"
            min={0}
            value={draft.price_year ?? ''}
            error={form.fields.price_year}
            onChange={(e) => put({ price_year: e.target.value })}
          />
        </div>
        <fieldset className="grid gap-3">
          <legend className="text-xl font-bold">{t.limits}</legend>
          <p className="text-muted">{t.limitsHint}</p>
          <div className="grid gap-4 sm:grid-cols-3">
            {keys
              .filter(({ kind }) => kind !== 'FEATURE')
              .map(({ key, name }) => (
                <Field
                  key={key}
                  label={key === 'STORAGE_MB' ? t.gb : name}
                  hint={key === 'STUDENTS' ? t.studentsHint : undefined}
                  type="number"
                  min={0}
                  value={limits[key]}
                  error={form.fields[`limits.${key}`]}
                  onChange={(e) => limit(key, e.target.value)}
                />
              ))}
          </div>
          <p role="status" className="text-warn font-semibold empty:hidden">
            {broken.length > 0 && t.promised(broken.map(({ name }) => name).join(', '))}
          </p>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-xl font-bold">{t.features}</legend>
          <div className="grid gap-x-4 sm:grid-cols-2">
            {keys
              .filter(({ kind }) => kind === 'FEATURE')
              .map(({ key, name }) => (
                <Check
                  key={key}
                  checked={limits[key] !== '0'}
                  onChange={(e) => limit(key, e.target.checked ? '' : '0')}
                >
                  {name}
                </Check>
              ))}
          </div>
        </fieldset>
        <div className="border-line border-t pt-4">
          <Check checked={draft.public} onChange={(e) => put({ public: e.target.checked })}>
            {t.isPublic}
          </Check>
          <Check checked={draft.active} onChange={(e) => put({ active: e.target.checked })}>
            {t.isActive}
          </Check>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {plansTexts.save}
          </Button>
          <Cancel onClose={onClose}>{plansTexts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}

function Announce({
  plan,
  days,
  onSent,
  onClose,
}: {
  plan: Plan;
  days: number;
  onSent: (told: number) => void;
  onClose: () => void;
}) {
  const [first] = useState(() => dayOf(new Date(Date.now() + (days + 1) * 86_400_000)));
  const [on, setOn] = useState(first);
  const [note, setNote] = useState('');
  const form = useSubmit(async () => onSent((await plansApi.announce(plan.id, { on, note })).told));
  return (
    <Dialog title={t.announceOne(plan.name)} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-5">
        <p>{t.announceAbout(days)}</p>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.on}
          type="date"
          value={on}
          error={form.fields.on}
          onChange={(e) => setOn(e.target.value)}
        />
        <TextArea
          label={t.note}
          hint={t.noteHint}
          value={note}
          maxLength={600}
          rows={3}
          error={form.fields.note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.send}
          </Button>
          <Cancel onClose={onClose}>{plansTexts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
