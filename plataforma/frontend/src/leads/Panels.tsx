import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useSubmit } from '../ui/useSubmit';
import type {
  CrmSetup,
  Filters,
  Imported,
  LeadDetails,
  LeadInput,
  LeadsApi,
  Source,
  Stage,
  Twin,
} from './api';
import { OwnInputs } from '../institution/people/OwnInputs';
import { countries, country } from '../countries';
import { ContactRows } from '../ui/ContactRows';
import { PhoneField } from '../ui/PhoneField';
import { More } from '../ui/More';
import { blankLead } from './AskForm';
import { Wants } from './Wants';
import { Form } from './Form';
import { planOptions, titleOf } from './look';
import { texts as t, type Whose } from './texts';

/** Las que se eligen a mano: las demás las pone el sistema. */
const BY_HAND: Source[] = ['MANUAL', 'WHATSAPP', 'PHONE', 'REFERRAL', 'EVENT', 'BLOG', 'TEACHER'];

export function Add({
  api,
  whose,
  setup,
  onDone,
  onClose,
}: {
  api: LeadsApi;
  whose: Whose;
  setup: CrmSetup | null;
  onDone: (id: string, isNew: boolean) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(blankLead);
  const [source, setSource] = useState<Source>('MANUAL');
  const own = whose !== 'platform';
  const [more, setMore] = useState<LeadDetails & { other?: boolean }>({
    last_name: '',
    product: '',
    own: {},
    contacts: [],
  });
  const [phoneOf, setPhoneOf] = useState(country);
  const [twins, setTwins] = useState<Twin[] | null>(null);
  const form = useSubmit(async () => {
    const { last_name, product, own: values, contacts, company = '' } = more;
    const details = {
      last_name,
      product,
      contacts,
      phone_country: phoneOf,
      ...(own && { own: values, company }),
    };
    const made = await api.add({ ...draft, source, ...details }, twins !== null);
    if ('id' in made) onDone(made.id, true);
    else setTwins(made.twins);
  });
  const field = (name: Exclude<keyof LeadInput, 'consent'>) => ({
    value: draft[name],
    error: form.fields[name],
    onChange: (e: { target: { value: string } }) => {
      setDraft((now) => ({ ...now, [name]: e.target.value }));
      if (name === 'email' || name === 'phone') setTwins(null);
    },
  });
  return (
    <Form title={t.add} action={twins ? t.repeated.anyway : t.save} form={form} onClose={onClose}>
      <div className="grid items-start gap-5 sm:grid-cols-2">
        <Field label={t.firstName} maxLength={120} autoFocus {...field('name')} />
        <Field
          label={t.optional(t.lastName)}
          maxLength={120}
          value={more.last_name}
          error={form.fields.last_name}
          onChange={(e) => setMore({ ...more, last_name: e.target.value })}
        />
      </div>
      {own ? (
        <Wants
          setup={setup}
          value={{ ...more, interest: draft.interest }}
          error={form.fields.product ?? form.fields.interest}
          onChange={({ product, interest, other }) => {
            setMore({ ...more, product, other });
            setDraft((now) => ({ ...now, interest }));
          }}
        />
      ) : (
        <>
          <Field
            label={t.optional(t.words[whose].interest)}
            maxLength={160}
            {...field('interest')}
          />
          <Select
            label={t.data.plan}
            options={planOptions(setup)}
            value={more.product}
            error={form.fields.product}
            onChange={(e) => setMore({ ...more, product: e.target.value })}
          />
        </>
      )}
      <Field label={t.email} type="email" maxLength={254} {...field('email')} />
      <PhoneField
        label={t.phone}
        value={draft.phone}
        country={phoneOf}
        error={form.fields.phone}
        onChange={(next) => {
          setDraft((now) => ({ ...now, phone: next.phone }));
          setPhoneOf(next.country);
          setTwins(null);
        }}
      />
      {whose === 'platform' && (
        <Field label={t.optional(t.size)} inputMode="numeric" maxLength={7} {...field('size')} />
      )}
      <Select
        label={t.data.source}
        options={Object.fromEntries(BY_HAND.map((s) => [s, t.sources[s]]))}
        value={source}
        onChange={(e) => setSource(e.target.value as Source)}
        error={form.fields.source}
      />
      <OwnInputs
        fields={setup?.fields ?? []}
        value={more.own}
        errors={form.fields}
        onChange={(own) => setMore({ ...more, own })}
      />
      <TextArea label={t.about} rows={2} maxLength={1000} {...field('message')} />
      <More wrong={Object.keys(form.fields).some((name) => name.startsWith('contacts'))}>
        {own && (
          <Field
            label={t.data.worksAt}
            hint={t.data.worksAtHint}
            maxLength={160}
            value={more.company ?? ''}
            error={form.fields.company}
            onChange={(e) => setMore({ ...more, company: e.target.value })}
          />
        )}
        <ContactRows
          title={t.contacts.others}
          detail={t.contacts.othersDetail}
          rows={more.contacts}
          errors={form.fields}
          onChange={(contacts) => setMore({ ...more, contacts })}
        />
      </More>
      <Check
        checked={draft.consent}
        onChange={(e) => setDraft((now) => ({ ...now, consent: e.target.checked }))}
      >
        {t.consentAdd}
      </Check>
      {twins && (
        <div role="alert" className="bg-warn-soft grid gap-2 rounded-xl p-4">
          <p className="font-semibold">{t.repeated.about}</p>
          <ul className="grid gap-1">
            {twins.map((twin) => (
              <li key={twin.id} className="flex flex-wrap items-center justify-between gap-x-3">
                <span className="min-w-0 break-words">{titleOf(twin, whose)}</span>
                <button
                  type="button"
                  aria-label={`${t.repeated.open}: ${titleOf(twin, whose)}`}
                  onClick={() => onDone(twin.id, false)}
                  className="min-h-11 font-semibold underline"
                >
                  {t.repeated.open}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Form>
  );
}

export function Import({
  api,
  whose,
  fields,
  onLoaded,
  onClose,
}: {
  api: LeadsApi;
  whose: Whose;
  /** Los datos propios de la institución, que también se pueden traer. */
  fields: string[];
  onLoaded: () => void;
  onClose: () => void;
}) {
  const i = t.importing;
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<Imported | null>(null);
  const form = useSubmit(async () => {
    if (file === null) return;
    setResult(await api.import(file));
    onLoaded();
  });
  if (result === null)
    return (
      <Form title={i.title} action={form.busy ? i.busy : i.submit} form={form} onClose={onClose}>
        <p>{i.about}</p>
        <p className="text-muted">
          {i.also[whose]} {fields.length > 0 && i.own(fields)}
        </p>
        <Field
          label={i.file}
          type="file"
          accept=".xlsx,.csv"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          error={form.fields.file}
          className="py-2.5"
        />
      </Form>
    );
  const rows = (title: string, list: { row: number; text: string }[]) =>
    list.length > 0 && (
      <div className="grid gap-2">
        <p className="font-semibold">{title}</p>
        <ul className="border-line divide-line max-h-60 divide-y overflow-y-auto rounded-xl border px-4">
          {list.map((r) => (
            <li key={r.row} className="py-2 break-words">
              <strong>{i.row(r.row)}</strong>: {r.text}
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <Dialog title={i.title} onClose={onClose}>
      <div className="grid gap-5">
        <p role="status" className="text-lg font-semibold">
          {i.created(result.created)}
        </p>
        {(result.assumed ?? 0) > 0 && (
          <p>{i.assumed(result.assumed ?? 0, countries[country()]?.[0] ?? '')}</p>
        )}
        {rows(
          i.repeated,
          result.repeated.map((r) => ({ row: r.row, text: r.name })),
        )}
        {rows(
          i.errors,
          result.errors.map((r) => ({ row: r.row, text: r.message })),
        )}
      </div>
    </Dialog>
  );
}

export function SaveView({
  api,
  filters,
  onDone,
  onClose,
}: {
  api: LeadsApi;
  filters: Filters;
  onDone: (setup: CrmSetup) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [shared, setShared] = useState(false);
  const form = useSubmit(async () => onDone(await api.saveView(null, { name, shared, filters })));
  return (
    <Form title={t.views.title} form={form} onClose={onClose}>
      <p>{t.views.about}</p>
      <Field
        label={t.views.name}
        maxLength={60}
        value={name}
        autoFocus
        onChange={(e) => setName(e.target.value)}
        error={form.fields.name}
      />
      <Check checked={shared} onChange={(e) => setShared(e.target.checked)}>
        {t.views.shared}
      </Check>
    </Form>
  );
}

type Draft = Omit<Stage, 'chance'> & { chance: string; key: string };

export function Stages({
  api,
  stages,
  onDone,
  onClose,
}: {
  api: LeadsApi;
  stages: Stage[];
  onDone: (setup: CrmSetup) => void;
  onClose: () => void;
}) {
  const s = t.stages;
  const [list, setList] = useState<Draft[]>(() =>
    stages.map((x) => ({ ...x, chance: String(x.chance), key: x.id })),
  );
  const form = useSubmit(async () =>
    onDone(
      await api.stages(
        list.map(({ id, name, chance }) => ({
          ...(id && { id }),
          name,
          chance: chance as unknown as number,
        })),
      ),
    ),
  );
  const set = (key: string, next: Partial<Draft>) =>
    setList((now) => now.map((x) => (x.key === key ? { ...x, ...next } : x)));
  const swap = (at: number, to: number) =>
    setList((now) => {
      const next = [...now];
      const [moved] = next.splice(at, 1);
      if (moved) next.splice(to, 0, moved);
      return next;
    });
  const problem = Object.values(form.fields)[0];
  return (
    <Form title={s.title} form={form} wide onClose={onClose}>
      <p>{s.about}</p>
      {problem && <Notice>{problem}</Notice>}
      <ol className="sheet divide-line divide-y">
        {list.map((stage, i) => {
          const closed = stage.kind === 'WON' || stage.kind === 'LOST';
          return (
            <li key={stage.key} className="flex flex-wrap items-center gap-2 py-2">
              <span className="grid min-w-0 flex-1 basis-48 gap-0.5">
                <input
                  aria-label={s.name(i + 1)}
                  value={stage.name}
                  maxLength={40}
                  onChange={(e) => set(stage.key, { name: e.target.value })}
                  className="border-muted bg-surface min-h-11 w-full rounded-lg border px-3"
                />
                {s.fixed[stage.kind] && s.fixed[stage.kind] !== stage.name && (
                  <span className="text-muted text-[0.9375rem]">{s.fixed[stage.kind]}</span>
                )}
              </span>
              <label className="flex items-center gap-1">
                <input
                  aria-label={s.chance(stage.name)}
                  inputMode="numeric"
                  value={stage.chance}
                  maxLength={3}
                  disabled={closed}
                  onChange={(e) => set(stage.key, { chance: e.target.value })}
                  className="border-muted bg-surface min-h-11 w-16 rounded-lg border px-3 text-right disabled:opacity-60"
                />
                %
              </label>
              <span className="flex">
                <Icon label={s.up(stage.name)} off={i === 0} run={() => swap(i, i - 1)}>
                  <ArrowUp aria-hidden="true" className="size-5" />
                </Icon>
                <Icon
                  label={s.down(stage.name)}
                  off={i === list.length - 1}
                  run={() => swap(i, i + 1)}
                >
                  <ArrowDown aria-hidden="true" className="size-5" />
                </Icon>
                <Icon
                  label={s.remove(stage.name)}
                  off={closed || stage.kind === 'NEW'}
                  run={() => setList((now) => now.filter((x) => x.key !== stage.key))}
                >
                  <Trash2 aria-hidden="true" className="size-5" />
                </Icon>
              </span>
            </li>
          );
        })}
      </ol>
      <Button
        look="plain"
        className="justify-self-start"
        disabled={list.length >= 15}
        onClick={() =>
          setList((now) => {
            // Antes de «Ganado» y «Perdido», que van al final
            const at = now.findIndex((x) => x.kind === 'WON' || x.kind === 'LOST');
            const next = [...now];
            next.splice(at < 0 ? now.length : at, 0, {
              id: '',
              key: `nueva-${String(Date.now())}`,
              name: '',
              kind: 'OPEN',
              chance: '50',
            });
            return next;
          })
        }
      >
        <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {s.add}
      </Button>
    </Form>
  );
}

export function Icon({
  label,
  off = false,
  run,
  children,
}: {
  label: string;
  off?: boolean;
  run: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={off}
      onClick={run}
      className="hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-30"
    >
      {children}
    </button>
  );
}
