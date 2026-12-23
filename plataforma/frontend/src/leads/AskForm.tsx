import { useState } from 'react';

import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useSubmit } from '../ui/useSubmit';
import type { LeadInput } from './api';
import { texts } from './texts';

const t = texts.form;
export const blankLead: LeadInput = {
  name: '',
  email: '',
  phone: '',
  interest: '',
  size: '',
  message: '',
  consent: false,
};

/** Pedir información sin tener cuenta. */
export function AskForm({
  labels,
  send,
}: {
  /** Si se pregunta por su institución y cuántos alumnos tiene. */
  labels?: { interest: string; size: string };
  send: (lead: LeadInput) => Promise<unknown>;
}) {
  const [draft, setDraft] = useState(blankLead);
  const [sent, setSent] = useState(false);
  const form = useSubmit(async () => {
    await send(draft);
    setSent(true);
  });
  if (sent)
    return (
      <div role="status" className="grid gap-2">
        <p className="text-xl font-bold">{t.done}</p>
        <p>{t.doneDetail}</p>
      </div>
    );
  const field = (name: Exclude<keyof LeadInput, 'consent'>) => ({
    value: draft[name],
    error: form.fields[name],
    onChange: (e: { target: { value: string } }) =>
      setDraft((now) => ({ ...now, [name]: e.target.value })),
  });
  return (
    <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
      {form.message && <Notice>{form.message}</Notice>}
      <Field label={texts.name} autoComplete="name" maxLength={120} {...field('name')} />
      <p className="text-muted">{t.reach}</p>
      <Field
        label={texts.email}
        type="email"
        autoComplete="email"
        maxLength={254}
        {...field('email')}
      />
      <Field label={texts.phone} type="tel" autoComplete="tel" maxLength={20} {...field('phone')} />
      {labels && (
        <>
          <Field
            label={texts.optional(labels.interest)}
            autoComplete="organization"
            maxLength={160}
            {...field('interest')}
          />
          <Field
            label={texts.optional(labels.size)}
            inputMode="numeric"
            maxLength={7}
            {...field('size')}
          />
        </>
      )}
      <TextArea label={texts.message} rows={3} maxLength={1000} {...field('message')} />
      <div className="grid gap-1">
        <Check
          checked={draft.consent}
          onChange={(e) => setDraft((now) => ({ ...now, consent: e.target.checked }))}
        >
          {t.consent}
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
