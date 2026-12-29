import { Cancel } from '../ui/Cancel';
import { useState } from 'react';

import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { api, type Institution } from './api';
import { texts } from './texts';

const t = texts.phone;

/** Para el único administrador de una institución: si hay otro, lo hace en *Docentes › Administradores*. */
export function PhoneForm({
  institution,
  onSaved,
  onClose,
}: {
  institution: Institution;
  onSaved: (email: string) => void;
  onClose: () => void;
}) {
  const [email, setEmail] = useState('');
  const form = useSubmit(async () => {
    await api.forgetPhone(institution.id, email);
    onSaved(email);
  });

  return (
    <Dialog title={t.title(institution.name)} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        <p>{t.detail}</p>
        <p className="font-semibold">{t.check}</p>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.email}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={form.fields.email}
          autoFocus
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.submit}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
