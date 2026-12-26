import { useState } from 'react';

import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { PasswordField } from '../ui/PasswordField';
import { useSubmit } from '../ui/useSubmit';
import { team } from './api';
import { texts } from './texts';

const t = texts.activate;

/** Con el enlace de la invitación se elige la contraseña. El código va después de «#»: no llega al servidor al abrir la página. */
export function Activate() {
  const [token] = useState(() => location.hash.slice(1));
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const form = useSubmit(async () => {
    await team.accept(token, password);
    setDone(true);
  });
  return (
    <Card owner={{ name: texts.brand }} title={done ? t.done : t.title}>
      {done ? (
        <>
          <p className="text-lg">{t.next}</p>
          <Link
            to="/"
            className="bg-brand text-on-brand rounded-button grid min-h-14 place-items-center px-6 text-lg font-semibold no-underline"
          >
            {t.enter}
          </Link>
        </>
      ) : (
        <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
          {(form.message ?? form.fields.token) && (
            <Notice>{form.message ?? form.fields.token}</Notice>
          )}
          <PasswordField
            label={t.password}
            hint={t.hint}
            autoComplete="new-password"
            value={password}
            autoFocus
            onChange={(e) => setPassword(e.target.value)}
            error={form.fields.password}
          />
          <Button type="submit" className="min-h-14 text-lg" disabled={form.busy}>
            {t.save}
          </Button>
        </form>
      )}
    </Card>
  );
}
