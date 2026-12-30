import { useState } from 'react';

import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useSubmit } from '../ui/useSubmit';
import type { CrmSetup, LeadChange, LeadsApi, OpenLead } from './api';
import { OwnInputs } from '../institution/people/OwnInputs';
import { texts, type Whose } from './texts';
import { Wants } from './Wants';

const t = texts.data;

export function DataForm({
  lead,
  api,
  setup,
  whose,
  onSaved,
}: {
  lead: OpenLead;
  api: LeadsApi;
  setup: CrmSetup;
  whose: Whose;
  onSaved: (next: OpenLead) => void;
}) {
  const platform = whose === 'platform';
  const [draft, setDraft] = useState({
    name: platform ? lead.name : (lead.first_name ?? lead.name),
    last_name: lead.last_name ?? '',
    product: lead.product ?? '',
    other: undefined as boolean | undefined,
    own: lead.own ?? {},
    interest: lead.interest ?? '',
    email: lead.email ?? '',
    phone: lead.phone ?? '',
    size: lead.size === null ? '' : String(lead.size),
    kind: lead.kind ?? '',
    source: lead.source as string,
    plan: lead.plan ?? '',
    amount: lead.amount ?? '',
    ruc: lead.ruc ?? '',
    city: lead.city ?? '',
    uses_now: lead.uses_now ?? '',
    tags: lead.tags.join(', '),
    no_contact: lead.no_contact,
  });
  const [saved, setSaved] = useState(false);
  const form = useSubmit(async () => {
    const { kind, tags, other, last_name, product, own, ...rest } = draft;
    const list = tags.split(',').map((x) => x.trim());
    // Eligió «Otro» y no escribió qué: no le interesa nada todavía
    if (other && !rest.interest.trim()) rest.interest = '';
    const body: LeadChange = {
      ...rest,
      tags: [...new Set(list.filter(Boolean))],
      ...(platform ? { kind } : { last_name, product, own }),
    };
    onSaved(await api.change(lead.id, body));
    setSaved(true);
  });
  const set = (next: Partial<typeof draft>) => {
    setDraft((now) => ({ ...now, ...next }));
    setSaved(false);
  };
  const field = (name: Exclude<keyof typeof draft, 'no_contact' | 'own' | 'other'>) => ({
    value: draft[name],
    error: form.fields[name],
    onChange: (e: { target: { value: string } }) => set({ [name]: e.target.value }),
  });
  const plans = 'planes-de-prospectos';
  return (
    <form onSubmit={form.onSubmit} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {form.message && <Notice>{form.message}</Notice>}
      <div className="grid items-start gap-4 sm:grid-cols-2">
        {platform ? (
          <>
            <Field label={t.name} maxLength={120} {...field('name')} />
            <Field label={texts.words[whose].interest} maxLength={160} {...field('interest')} />
          </>
        ) : (
          <>
            <Field label={texts.firstName} maxLength={120} {...field('name')} />
            <Field label={texts.lastName} maxLength={120} {...field('last_name')} />
            <Wants
              setup={setup}
              value={draft}
              error={form.fields.product ?? form.fields.interest}
              onChange={set}
            />
          </>
        )}
        <Field label={t.email} type="email" maxLength={254} {...field('email')} />
        <Field label={t.phone} type="tel" maxLength={20} {...field('phone')} />
        {platform && (
          <>
            <Select label={t.kind} options={{ '': t.noKind, ...texts.kinds }} {...field('kind')} />
            <Field label={t.size} inputMode="numeric" maxLength={7} {...field('size')} />
            <Field label={t.plan} maxLength={60} list={plans} {...field('plan')} />
            <datalist id={plans}>
              {setup.plans.map((plan) => (
                <option key={plan} value={plan} />
              ))}
            </datalist>
          </>
        )}
        <Field
          label={`${texts.words[whose].monthly} (S/)`}
          inputMode="decimal"
          maxLength={10}
          {...field('amount')}
        />
        <Field label={t.ruc} inputMode="numeric" maxLength={11} {...field('ruc')} />
        <Field label={t.city} maxLength={80} {...field('city')} />
        {platform && <Field label={t.uses} maxLength={80} {...field('uses_now')} />}
        <Select label={t.source} options={texts.sources} {...field('source')} />
        <OwnInputs
          fields={setup.fields ?? []}
          value={draft.own}
          errors={form.fields}
          onChange={(own) => set({ own })}
        />
        <Field
          label={t.tags}
          hint={t.tagsHint}
          value={draft.tags}
          onChange={(e) => set({ tags: e.target.value })}
          error={Object.entries(form.fields).find(([k]) => k.startsWith('tags'))?.[1]}
        />
      </div>
      <Check checked={draft.no_contact} onChange={(e) => set({ no_contact: e.target.checked })}>
        {t.noContact}
      </Check>
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={form.busy}>
          {t.save}
        </Button>
        <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
          {saved && t.saved}
        </p>
      </div>
    </form>
  );
}
