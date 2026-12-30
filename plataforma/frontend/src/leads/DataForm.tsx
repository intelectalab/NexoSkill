import { useState } from 'react';

import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { country } from '../countries';
import { Notice } from '../ui/Notice';
import { PhoneField } from '../ui/PhoneField';
import { Select } from '../ui/Select';
import { useSubmit } from '../ui/useSubmit';
import type { CrmSetup, LeadChange, LeadsApi, OpenLead } from './api';
import { planOptions } from './look';
import { OwnInputs } from '../institution/people/OwnInputs';
import { texts, type Whose } from './texts';
import { Wants } from './Wants';

const t = texts.data;
/** El plan que se escribió antes de poder elegirlo de la lista. */
const WRITTEN = 'escrito';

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
    name: lead.first_name ?? lead.name,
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
    company: lead.company ?? '',
    phone_country: country(),
    tags: lead.tags.join(', '),
    no_contact: lead.no_contact,
  });
  const [saved, setSaved] = useState(false);
  const form = useSubmit(async () => {
    const { kind, tags, other, last_name, product, own, company, phone_country, plan, ...rest } =
      draft;
    const list = tags.split(',').map((x) => x.trim());
    // Eligió «Otro» y no escribió qué: no le interesa nada todavía
    if (other && !rest.interest.trim()) rest.interest = '';
    const body: LeadChange = {
      ...rest,
      tags: [...new Set(list.filter(Boolean))],
      last_name,
      // Solo si lo escribió de nuevo: el que ya tenía su país lo conserva
      ...((rest.phone !== (lead.phone ?? '') || !lead.phone_full) && { phone_country }),
      ...(platform
        ? // Uno que ya no se vende se queda como estaba mientras no se elija otro
          {
            kind,
            ...((product !== (lead.product ?? '') || plan !== (lead.plan ?? '')) && {
              product,
              plan,
            }),
          }
        : { product, own, company }),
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
  return (
    <form onSubmit={form.onSubmit} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {form.message && <Notice>{form.message}</Notice>}
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field label={texts.firstName} maxLength={120} {...field('name')} />
        <Field label={texts.lastName} maxLength={120} {...field('last_name')} />
        {platform ? (
          <Field label={texts.words[whose].interest} maxLength={160} {...field('interest')} />
        ) : (
          <Wants
            setup={setup}
            value={draft}
            error={form.fields.product ?? form.fields.interest}
            onChange={set}
          />
        )}
        <Field label={t.email} type="email" maxLength={254} {...field('email')} />
        {lead.phone_full && draft.phone === lead.phone ? (
          <Field label={t.phone} type="tel" maxLength={20} {...field('phone')} />
        ) : (
          <PhoneField
            label={t.phone}
            value={draft.phone}
            country={draft.phone_country}
            error={form.fields.phone}
            onChange={(next) => set({ phone: next.phone, phone_country: next.country })}
          />
        )}
        {platform && (
          <>
            <Select label={t.kind} options={{ '': t.noKind, ...texts.kinds }} {...field('kind')} />
            <Field label={t.size} inputMode="numeric" maxLength={7} {...field('size')} />
            <Select
              label={t.plan}
              options={planOptions(
                setup,
                lead.plan ? { [lead.product ?? WRITTEN]: lead.plan } : {},
              )}
              value={draft.product || (draft.plan ? WRITTEN : '')}
              error={form.fields.product}
              onChange={(e) => {
                const chosen = e.target.value;
                set(
                  chosen === WRITTEN || chosen === (lead.product ?? '-')
                    ? { product: lead.product ?? '', plan: lead.plan ?? '' }
                    : { product: chosen, plan: '' },
                );
              }}
            />
          </>
        )}
        <div data-aim="amount">
          <Field
            label={`${texts.words[whose].monthly} (S/)`}
            inputMode="decimal"
            maxLength={10}
            {...field('amount')}
          />
        </div>
        {platform || country() === 'PE' ? (
          <Field label={t.ruc} inputMode="numeric" maxLength={11} {...field('ruc')} />
        ) : (
          <Field label={t.document} maxLength={20} {...field('ruc')} />
        )}
        <Field label={t.city} maxLength={80} {...field('city')} />
        {platform ? (
          <Field label={t.uses} maxLength={80} {...field('uses_now')} />
        ) : (
          <Field label={t.worksAt} maxLength={160} {...field('company')} />
        )}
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
