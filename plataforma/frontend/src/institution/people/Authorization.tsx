import { useState } from 'react';

import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { Select } from '../../ui/Select';
import { useSubmit } from '../../ui/useSubmit';
import { api, type Person } from '../api';
import { texts } from '../texts';

const t = texts.authorization;

export function Authorization({
  person,
  onChanged,
}: {
  person: Person;
  onChanged: (person: Person) => void;
}) {
  const [input, setInput] = useState({
    guardian_name: '',
    guardian_relationship: '',
    guardian_document: '',
    signed: false,
  });
  const register = useSubmit(async () => onChanged(await api.authorize(person.id, input)));
  const withdraw = useSubmit(async () => onChanged(await api.withdrawAuthorization(person.id)));
  const { guardian } = person;

  return (
    <section className="border-line grid gap-4 rounded-xl border-2 p-4">
      <h3 className="text-xl font-bold">{t.title}</h3>
      {guardian ? (
        <>
          <p>{t.by(guardian.name, guardian.relationship, guardian.document)}</p>
          {withdraw.message && <Notice>{withdraw.message}</Notice>}
          <Button
            look="plain"
            disabled={withdraw.busy}
            onClick={withdraw.run}
            className="justify-self-start"
          >
            {t.withdraw}
          </Button>
          <p className="text-muted">{t.withdrawDetail}</p>
        </>
      ) : (
        <form onSubmit={register.onSubmit} className="grid gap-4" noValidate>
          <p>{t.needed}</p>
          {register.message && <Notice>{register.message}</Notice>}
          <Field
            label={t.name}
            maxLength={120}
            autoComplete="off"
            value={input.guardian_name}
            onChange={(e) => setInput({ ...input, guardian_name: e.target.value })}
            error={register.fields.guardian_name}
          />
          <Select
            label={t.relationship}
            options={t.relationships}
            value={input.guardian_relationship}
            onChange={(e) => setInput({ ...input, guardian_relationship: e.target.value })}
            error={register.fields.guardian_relationship}
          />
          <Field
            label={t.document}
            maxLength={20}
            autoComplete="off"
            value={input.guardian_document}
            onChange={(e) => setInput({ ...input, guardian_document: e.target.value })}
            error={register.fields.guardian_document}
          />
          <Check
            checked={input.signed}
            onChange={(e) => setInput({ ...input, signed: e.target.checked })}
            error={register.fields.signed}
          >
            {t.signed}
          </Check>
          <Button type="submit" disabled={register.busy} className="justify-self-start">
            {t.submit}
          </Button>
        </form>
      )}
    </section>
  );
}
