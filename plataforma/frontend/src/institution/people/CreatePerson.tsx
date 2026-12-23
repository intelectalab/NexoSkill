import { useState } from 'react';

import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Notice } from '../../ui/Notice';
import { useSubmit } from '../../ui/useSubmit';
import { type AccessKey, api, type Person, type Role } from '../api';
import { texts } from '../texts';
import { PersonFields } from './PersonFields';

const t = texts.person;

export function CreatePerson({
  role,
  onSaved,
  onClose,
}: {
  role: Role;
  onSaved: (message: string | null, access: AccessKey | null, person: Person) => void;
  onClose: () => void;
}) {
  const [input, setInput] = useState({
    first_name: '',
    last_name: '',
    email: '',
    code: '',
    birth_date: '',
  });
  const form = useSubmit(async () => {
    const { data: person, key } = await api.create(role, input);
    const name = `${person.first_name} ${person.last_name}`;
    const message = person.needs_authorization
      ? t.waiting
      : person.email !== null
        ? t.invited(person.email)
        : null;
    onSaved(message, key === null ? null : { name, code: person.code, key }, person);
  });

  return (
    <Dialog title={texts.roles[role][1]} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <PersonFields role={role} value={input} errors={form.fields} onChange={setInput} />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.create}
          </Button>
          <Button look="plain" onClick={onClose}>
            {texts.cancel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
