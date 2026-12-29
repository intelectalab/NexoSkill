import { useState } from 'react';

import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { PasswordField } from '../ui/PasswordField';
import { useSubmit } from '../ui/useSubmit';
import { api, type Me } from './api';
import { texts } from './texts';

export function ChangePassword({ me, onSaved }: { me: Me; onSaved: () => void }) {
  const t = texts.change;
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const form = useSubmit(async () => {
    await api.changePassword(current, password);
    onSaved();
  });

  return (
    <form onSubmit={form.onSubmit} className="grid max-w-md gap-5" noValidate>
      {form.message && <Notice>{form.message}</Notice>}
      <PasswordField
        label={t.current}
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
        error={form.fields.current}
      />
      <PasswordField
        label={texts.choose.password}
        hint={texts.choose.hint(me.min_password)}
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={form.fields.password}
      />
      <Button
        type="submit"
        className="justify-self-start"
        disabled={form.busy || current === '' || password === ''}
        reason={current === '' ? t.needsCurrent : password === '' ? t.needsNew : null}
        needs={current === '' ? t.current : texts.choose.password}
      >
        {t.submit}
      </Button>
    </form>
  );
}
