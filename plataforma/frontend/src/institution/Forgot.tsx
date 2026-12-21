import { useState } from 'react';

import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { api, type Institution } from './api';
import { texts } from './texts';

export function Forgot({ institution, onBack }: { institution: Institution; onBack: () => void }) {
  const t = texts.forgot;
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const form = useSubmit(async () => {
    await api.forgot(email);
    setSent(true);
  });

  return (
    <Card
      color={institution.brand_color}
      eyebrow={institution.name}
      title={sent ? t.sentTitle : t.title}
    >
      {sent ? (
        <p role="status">{t.sent}</p>
      ) : (
        <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
          <p>{t.detail}</p>
          {form.message && <Notice>{form.message}</Notice>}
          <Field
            label={t.email}
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={form.fields.email}
            autoFocus
          />
          <Button type="submit" disabled={form.busy}>
            {t.submit}
          </Button>
        </form>
      )}
      <p className="text-muted">{t.noEmail}</p>
      <Button look="plain" onClick={onBack}>
        {texts.back}
      </Button>
    </Card>
  );
}
