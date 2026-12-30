import { useState } from 'react';

import { askNexoSkill, type Origin } from '../leads/api';
import { texts as leads } from '../leads/texts';
import { hrefOf } from '../router';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { PhoneField } from '../ui/PhoneField';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useSubmit } from '../ui/useSubmit';
import type { Landing, SolutionKind } from './api';
import { pages, SOLUTIONS } from './pages';
import { pageTexts } from './pageTexts';
import { solutionFor } from './solutions';

const t = pageTexts.form;

/** Escribirle a NexoSkill. Llega a Prospectos, en la administración, con la página de donde vino. */
export function SiteForm({ landing, origin }: { landing: Landing; origin: Origin }) {
  const [draft, setDraft] = useState({
    name: '',
    interest: '',
    email: '',
    phone: '',
    size: '',
    message: '',
    consent: false,
    kind: '' as SolutionKind | '',
    phone_country: 'PE',
  });
  const [sent, setSent] = useState(false);
  const form = useSubmit(async () => {
    await askNexoSkill({ ...draft, origin });
    setSent(true);
  });
  const teacher = origin === 'TEACHER';
  const set = (changes: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...changes }));
  const field = (name: 'name' | 'interest' | 'email' | 'size') => ({
    value: draft[name],
    error: form.fields[name],
    onChange: (e: { target: { value: string } }) => set({ [name]: e.target.value }),
  });
  if (sent)
    return (
      <div role="status" className="grid gap-2">
        <p className="text-xl font-bold">{leads.form.done}</p>
        <p>{leads.form.doneDetail}</p>
      </div>
    );
  return (
    <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
      {form.message && <Notice>{form.message}</Notice>}
      <div className="grid items-start gap-3.5 @[560px]:grid-cols-2">
        <Field label={t.name} autoComplete="name" maxLength={120} {...field('name')} />
        <Field
          label={t.institution}
          autoComplete="organization"
          maxLength={160}
          {...field('interest')}
        />
        <Field
          label={t.email}
          type="email"
          autoComplete="email"
          maxLength={254}
          {...field('email')}
        />
        <PhoneField
          label={t.phone}
          autoComplete="tel"
          value={draft.phone}
          country={draft.phone_country}
          error={form.fields.phone}
          onChange={(next) => set({ phone: next.phone, phone_country: next.country })}
        />
        {!teacher && (
          <>
            <Select
              label={t.kind}
              options={{
                '': t.choose,
                ...Object.fromEntries(SOLUTIONS.map((kind) => [kind, solutionFor(kind, []).name])),
              }}
              value={draft.kind}
              error={form.fields.kind}
              onChange={(e) => set({ kind: e.target.value as SolutionKind | '' })}
            />
            <Field label={t.size} inputMode="numeric" maxLength={7} {...field('size')} />
          </>
        )}
      </div>
      <TextArea
        label={teacher ? t.subject : t.message}
        rows={3}
        maxLength={1000}
        value={draft.message}
        error={form.fields.message}
        onChange={(e) => set({ message: e.target.value })}
      />
      <div className="grid gap-1">
        <Check checked={draft.consent} onChange={(e) => set({ consent: e.target.checked })}>
          {t.consent}
          {landing.privacy && (
            <>
              , {t.consentPolicy}{' '}
              <a
                href={hrefOf(pages.privacy)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-brand-ink underline"
              >
                {t.policy}
              </a>
            </>
          )}
          .
        </Check>
        {form.fields.consent && (
          <p role="alert" className="text-bad font-semibold">
            {form.fields.consent}
          </p>
        )}
      </div>
      <Button type="submit" disabled={form.busy} className="justify-self-start">
        {t.send}
      </Button>
    </form>
  );
}
