import { useState } from 'react';

import { useSay } from '../../template';
import { Button } from '../../ui/Button';
import { Confirm } from '../../ui/Confirm';
import { Field } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { useSubmit } from '../../ui/useSubmit';
import { api, type Person } from '../api';
import { texts } from './rolesTexts';

const t = texts.roles.second;

/** Una persona puede enseñar en un curso y estudiar otro: se le suma el segundo rol, o se le quita uno de los dos. */
export function SecondRole({
  person,
  onChanged,
}: {
  person: Person;
  onChanged: (next: Person, message: string) => void;
}) {
  const say = useSay();
  const [birthDate, setBirthDate] = useState('');
  const [taking, setTaking] = useState<{ role: Person['role']; name: string } | null>(null);
  const has = person.roles ?? [{ id: person.role_id, name: person.role_name, role: person.role }];
  const missing = person.role === 'STUDENT' ? 'TEACHER' : 'STUDENT';
  const form = useSubmit(async () => {
    const next = await api.giveRole(person.id, missing, birthDate);
    onChanged(next, t.given(say(next.roles?.find((r) => r.role === missing)?.name ?? '')));
  });
  // Solo se pide si la institución la exige y todavía no se sabe
  const asksBirth = 'birth_date' in form.fields || birthDate !== '';
  const problem = form.message ?? form.fields.role;
  return (
    <section className="border-line grid justify-items-start gap-3 border-t pt-5">
      {has.length > 1 ? (
        has.map((r) => (
          <Button key={r.id} look="plain" onClick={() => setTaking(r)}>
            {t.take(say(r.name))}
          </Button>
        ))
      ) : (
        <form onSubmit={form.onSubmit} className="grid justify-items-start gap-3" noValidate>
          <h3 className="text-xl font-bold">{t.title}</h3>
          <p className="text-muted">{say(t.about[missing])}</p>
          {problem && <Notice>{problem}</Notice>}
          {asksBirth && (
            <Field
              label={t.birthDate}
              type="date"
              value={birthDate}
              error={form.fields.birth_date}
              onChange={(e) => setBirthDate(e.target.value)}
            />
          )}
          <Button type="submit" look="plain" disabled={form.busy}>
            {say(t.give[missing])}
          </Button>
        </form>
      )}
      {taking && (
        <Confirm
          title={t.takeTitle(say(taking.name), person.first_name)}
          detail={say(taking.role === 'STUDENT' ? t.takeStudent : t.takeStaff)}
          action={t.take(say(taking.name))}
          onConfirm={async () => {
            onChanged(await api.takeRole(person.id, taking.role), t.taken(say(taking.name)));
          }}
          onClose={() => setTaking(null)}
        />
      )}
    </section>
  );
}
