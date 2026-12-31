import { createContext, useContext, useState } from 'react';

import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { PhoneField } from '../ui/PhoneField';
import { Select } from '../ui/Select';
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

/** Qué le pregunta la institución a quien pide información, para saber qué cursos ofrecerle. */
export const AskedInterest = createContext<{ name: string; choices: string[] } | null>(null);

/** Pedir información sin tener cuenta. */
export function AskForm({
  send,
  country: usual,
}: {
  send: (lead: LeadInput & { phone_country?: string; choice?: string }) => Promise<unknown>;
  /** El país de la institución: sin él, el teléfono va como se escriba. */
  country?: string | undefined;
}) {
  const [country, setCountry] = useState(usual ?? 'PE');
  const [draft, setDraft] = useState(blankLead);
  const [sent, setSent] = useState(false);
  const asked = useContext(AskedInterest);
  const [choice, setChoice] = useState('');
  const form = useSubmit(async () => {
    await send(
      usual === undefined ? draft : { ...draft, phone_country: country, ...(choice && { choice }) },
    );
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
      {usual === undefined ? (
        <Field
          label={texts.phone}
          type="tel"
          autoComplete="tel"
          maxLength={20}
          {...field('phone')}
        />
      ) : (
        <PhoneField
          label={texts.phone}
          autoComplete="tel"
          value={draft.phone}
          country={country}
          error={form.fields.phone}
          onChange={(next) => {
            setDraft((now) => ({ ...now, phone: next.phone }));
            setCountry(next.country);
          }}
        />
      )}
      {asked && (
        <Select
          label={t.maybe(asked.name)}
          options={{
            '': t.noChoice,
            ...Object.fromEntries(asked.choices.map((c) => [`=${c}`, c])),
          }}
          value={choice && `=${choice}`}
          onChange={(e) => setChoice(e.target.value.slice(1))}
        />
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
