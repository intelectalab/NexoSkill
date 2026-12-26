import { useState } from 'react';

import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { api, type Institution } from './api';
import { texts } from './texts';

/** Quien todavía no tiene cuenta la crea, donde la institución lo permite. */
export function SignUp({ institution, onBack }: { institution: Institution; onBack: () => void }) {
  const t = texts.signUp;
  const [input, setInput] = useState({ first_name: '', last_name: '', email: '', birth_date: '' });
  const [sent, setSent] = useState(false);
  const form = useSubmit(async () => {
    await api.signUp(input);
    setSent(true);
  });
  const field = (name: keyof typeof input) => ({
    value: input[name],
    error: form.fields[name],
    onChange: (e: { target: { value: string } }) =>
      setInput((now) => ({ ...now, [name]: e.target.value })),
  });

  return (
    <Card owner={institution} title={sent ? t.sentTitle : t.title}>
      {sent ? (
        <div role="status" className="grid gap-3">
          <p>{t.sent(input.email)}</p>
          <p className="text-muted">{t.minor}</p>
        </div>
      ) : (
        <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
          {form.message && <Notice>{form.message}</Notice>}
          <Field label={t.first} autoComplete="given-name" autoFocus {...field('first_name')} />
          <Field label={t.last} autoComplete="family-name" {...field('last_name')} />
          <Field
            label={t.email}
            type="email"
            autoComplete="email"
            hint={t.emailHint}
            {...field('email')}
          />
          <Field label={t.birth} type="date" autoComplete="bday" {...field('birth_date')} />
          <Button type="submit" disabled={form.busy}>
            {t.submit}
          </Button>
        </form>
      )}
      <Button look="plain" onClick={onBack}>
        {texts.back}
      </Button>
    </Card>
  );
}
