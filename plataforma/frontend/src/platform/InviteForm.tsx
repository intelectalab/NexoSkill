import { Cancel } from '../ui/Cancel';
import { useState } from 'react';

import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { api, type Institution } from './api';
import { texts } from './texts';

const t = texts.invite;

export function InviteForm({
  institution,
  onSaved,
  onClose,
}: {
  institution: Institution;
  onSaved: (email: string) => void;
  onClose: () => void;
}) {
  const [person, setPerson] = useState({ first_name: '', last_name: '', email: '' });
  const form = useSubmit(async () => {
    await api.inviteAdministrator(institution.id, person);
    onSaved(person.email);
  });

  return (
    <Dialog title={t.title(institution.name)} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        <p>{t.detail}</p>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.firstName}
          value={person.first_name}
          onChange={(e) => setPerson({ ...person, first_name: e.target.value })}
          error={form.fields.first_name}
          autoFocus
        />
        <Field
          label={t.lastName}
          value={person.last_name}
          onChange={(e) => setPerson({ ...person, last_name: e.target.value })}
          error={form.fields.last_name}
        />
        <Field
          label={t.email}
          type="email"
          value={person.email}
          onChange={(e) => setPerson({ ...person, email: e.target.value })}
          error={form.fields.email}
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
