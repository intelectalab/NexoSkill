import { Cancel } from '../ui/Cancel';
import { type FormEvent, type ReactNode, useState } from 'react';

import { type ApiError, asApiError } from '../http';
import { levelNames } from '../theme/levelNames';
import type { Level } from '../theme/palette';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { api, type Institution, type InstitutionInput, shortUrl } from './api';
import { suggestSlug } from './slug';
import { texts } from './texts';

const t = texts.form;

export function InstitutionForm({
  institution,
  domain,
  byPath,
  start,
  send = api.create,
  title = t.create,
  extra,
  onSaved,
  onClose,
}: {
  institution: Institution | null;
  domain: string;
  /** dominio/colegio, y no colegio.dominio */
  byPath: boolean;
  /** Lo que ya se sabe de una nueva: la que nace de un prospecto. */
  start?: Partial<InstitutionInput>;
  send?: (input: InstitutionInput) => Promise<unknown>;
  title?: string;
  extra?: (fields: Record<string, string>) => ReactNode;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [input, setInput] = useState<InstitutionInput>({
    name: institution?.name ?? '',
    slug: institution?.slug ?? '',
    listed: institution?.listed ?? true,
    own_brand: institution?.own_brand ?? true,
    brand_color: institution?.brand_color ?? '#b0124a',
    level: institution?.level ?? 'SCHOOL',
    contact_email: institution?.contact_email ?? '',
    contact_phone: institution?.contact_phone ?? '',
    ...start,
  });
  const [slugTouched, setSlugTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const set = (changes: Partial<InstitutionInput>) =>
    setInput((current) => ({ ...current, ...changes }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await (institution ? api.update(institution.id, input) : send(input));
      onSaved();
    } catch (e) {
      setError(asApiError(e));
      setBusy(false);
    }
  };

  return (
    <Dialog title={institution ? t.edit : title} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)} className="grid gap-5" noValidate>
        {error && Object.keys(error.fields).length === 0 && <Notice>{error.message}</Notice>}
        <Field
          label={t.name}
          value={input.name}
          maxLength={150}
          onChange={(e) => {
            const name = e.target.value;
            set(institution || slugTouched ? { name } : { name, slug: suggestSlug(name) });
          }}
          error={error?.fields.name}
          autoFocus
        />
        {institution ? (
          <div>
            <p className="font-semibold">{t.slug}</p>
            <p className="text-muted break-all">{shortUrl(institution.url)}</p>
          </div>
        ) : (
          <Field
            label={t.slug}
            hint={byPath ? `${t.slugHint} ${domain}/${input.slug}` : t.slugHint}
            value={input.slug}
            maxLength={63}
            autoCapitalize="none"
            spellCheck={false}
            onChange={(e) => {
              setSlugTouched(true);
              set({ slug: e.target.value });
            }}
            error={error?.fields.slug}
            {...(!byPath && {
              suffix: <span className="text-muted break-all">.{domain}</span>,
            })}
          />
        )}
        <Select
          label={t.level}
          options={levelNames}
          value={input.level}
          onChange={(e) => set({ level: e.target.value as Level })}
          error={error?.fields.level}
        />
        <Field
          label={t.color}
          type="color"
          value={input.brand_color}
          onChange={(e) => set({ brand_color: e.target.value })}
          error={error?.fields.brand_color}
          className="max-w-24 px-1!"
        />
        <Field
          label={t.email}
          type="email"
          value={input.contact_email}
          onChange={(e) => set({ contact_email: e.target.value })}
          error={error?.fields.contact_email}
        />
        <Field
          label={t.phone}
          type="tel"
          value={input.contact_phone}
          onChange={(e) => set({ contact_phone: e.target.value })}
          error={error?.fields.contact_phone}
        />
        <Check
          checked={input.listed}
          onChange={(e) => set({ listed: e.target.checked })}
          error={error?.fields.listed}
        >
          {t.listed}
        </Check>
        <Check
          checked={input.own_brand}
          onChange={(e) => set({ own_brand: e.target.checked })}
          error={error?.fields.own_brand}
        >
          {t.ownBrand}
        </Check>
        {extra?.(error?.fields ?? {})}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={busy}>
            {institution ? t.submitEdit : t.submitCreate}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
