import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';

import { landingUrl } from '../place';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { api, type Institution, type Me, type NeedsCode, type Welcome } from './api';
import { texts } from './texts';
import { welcomeFor } from './welcome';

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
  const [visible, setVisible] = useState(false);
  const form = useSubmit(async () => {
    const result = await api.signIn(identifier, password);
    if ('choose_password' in result) onChoose(result);
    else onEnter(result);
  });

  return (
    <Card owner={institution} welcome={welcomeFor(institution)} title={t.title}>
      <p className="text-muted -mt-3">{t.detail(institution.name)}</p>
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
          type={visible ? 'text' : 'password'}
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={form.fields.password}
          suffix={
            <button
              type="button"
              aria-label={visible ? t.hide : t.show}
              onClick={() => setVisible(!visible)}
              className="hover:bg-soft grid size-12 place-items-center rounded-xl"
            >
              {visible ? (
                <EyeOff aria-hidden="true" className="size-5" />
              ) : (
                <Eye aria-hidden="true" className="size-5" />
              )}
            </button>
          }
        />
        <Button type="submit" disabled={form.busy}>
          {t.submit}
        </Button>
      </form>
      <button type="button" onClick={onForgot} className="min-h-11 justify-self-start underline">
        {t.forgot}
      </button>
      <div className="border-line text-muted grid gap-1 border-t pt-4">
        <p>{t.noAccount}</p>
        <a href={landingUrl()} className="flex min-h-11 items-center justify-self-start underline">
          {t.other}
        </a>
      </div>
    </Card>
  );
}
