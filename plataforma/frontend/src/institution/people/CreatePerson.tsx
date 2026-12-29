import { Cancel } from '../../ui/Cancel';
import { useState } from 'react';

import { useMay } from '../../permissions';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Notice } from '../../ui/Notice';
import { Select } from '../../ui/Select';
import { useLoad } from '../../ui/useLoad';
import { useSubmit } from '../../ui/useSubmit';
import { type AccessKey, api, type Person, type Role } from '../api';
import { texts } from '../texts';
import { PersonFields } from './PersonFields';
import { roles } from './rolesApi';
import { texts as roleTexts } from './rolesTexts';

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
  const setsRoles = useMay('roles.manage') && (role === 'TEACHER' || role === 'COORDINATOR');
  const [page] = useLoad(
    (signal) => (setsRoles ? roles.list(signal) : Promise.resolve(null)),
    role,
  );
  const options = page?.data.filter((r) => r.base_role === role) ?? [];
  const [chosen, setChosen] = useState('');
  const form = useSubmit(async () => {
    const { data: person, key } = await api.create(role, input, chosen);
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
        {options.length > 1 && (
          <Select
            label={roleTexts.roles.role}
            options={Object.fromEntries(options.map((r) => [r.system ? '' : r.id, r.name]))}
            value={chosen}
            onChange={(e) => setChosen(e.target.value)}
            error={form.fields.role_id}
          />
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.create}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
