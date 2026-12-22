import { useState } from 'react';

import { landingUrl } from '../place';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { api, type Institution, type Me, type NeedsCode, type Welcome } from './api';
import { texts } from './texts';

export function SignIn({
  institution,
  onEnter,
  onChoose,
  onForgot,
}: {
  institution: Institution;
  onEnter: (me: Me | NeedsCode) => void;
  onChoose: (welcome: Welcome) => void;
  onForgot: () => void;
}) {
  const t = texts.signIn;
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const form = useSubmit(async () => {
    const result = await api.signIn(identifier, password);
    if ('choose_password' in result) onChoose(result);
    else onEnter(result);
  });

  return (
    <Card color={institution.brand_color} eyebrow={institution.name} title={t.title}>
      {form.message && <Notice>{form.message}</Notice>}
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        <Field
          label={t.identifier}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          error={form.fields.identifier}
          autoFocus
        />
        <Field
          label={t.password}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={form.fields.password}
        />
        <Button type="submit" disabled={form.busy}>
          {t.submit}
        </Button>
      </form>
      <button type="button" onClick={onForgot} className="min-h-11 justify-self-start underline">
        {t.forgot}
      </button>
      <a href={landingUrl()} className="text-muted flex min-h-11 items-center underline">
        {t.other}
      </a>
    </Card>
  );
}
