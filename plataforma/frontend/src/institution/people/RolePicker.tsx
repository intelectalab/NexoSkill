import { useState } from 'react';

import { Button } from '../../ui/Button';
import { Notice } from '../../ui/Notice';
import { Select } from '../../ui/Select';
import { useLoad } from '../../ui/useLoad';
import { useSubmit } from '../../ui/useSubmit';
import { api, type Person } from '../api';
import { roles } from './rolesApi';
import { summary } from './roleSummary';
import { texts } from './rolesTexts';

const t = texts.roles;

/** Pasa a alguien del personal de un rol a otro. */
export function RolePicker({
  person,
  onChanged,
}: {
  person: Person;
  onChanged: (next: Person, message: string) => void;
}) {
  const [page, error] = useLoad((signal) => roles.list(signal), 'roles');
  const [chosen, setChosen] = useState(person.role_id);
  const form = useSubmit(async () => {
    const next = await api.changeRole(person.id, chosen);
    onChanged(next, t.roleChanged(next.role_name));
  });
  const staff = page?.data.filter(
    (r) => r.base_role === 'TEACHER' || r.base_role === 'COORDINATOR',
  );
  const role = staff?.find((r) => r.id === chosen);
  const becomesAdmin = person.role === 'TEACHER' && role?.base_role === 'COORDINATOR';
  if (!staff) return error ? <Notice>{error}</Notice> : null;
  return (
    <form
      onSubmit={form.onSubmit}
      className="border-line grid justify-items-start gap-3 border-t pt-5"
      noValidate
    >
      {form.message && <Notice>{form.message}</Notice>}
      <Select
        label={t.role}
        options={Object.fromEntries(staff.map((r) => [r.id, r.name]))}
        value={chosen}
        onChange={(e) => setChosen(e.target.value)}
        hint={role && summary(page?.permissions ?? [], role)}
        error={form.fields.role_id}
      />
      {becomesAdmin && <p className="text-muted">{t.toAdmin}</p>}
      <Button
        type="submit"
        look="plain"
        disabled={form.busy || chosen === person.role_id}
        reason={chosen === person.role_id && 'Es el rol que ya tiene: elige otro para cambiarlo.'}
      >
        {t.changeRole}
      </Button>
    </form>
  );
}
