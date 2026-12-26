import { useState } from 'react';

import type { SolutionKind } from '../landing/api';
import { type ClientInput, makeClient, type OpenLead } from '../leads/api';
import { isByPath } from '../router';
import type { Level } from '../theme/palette';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { InstitutionForm } from './InstitutionForm';
import { suggestSlug } from './slug';
import { texts } from './texts';

const t = texts.client;
const levels: Record<SolutionKind, Level> = {
  company: 'COMPANY',
  higher: 'HIGHER',
  academy: 'ACADEMY',
  center: 'CENTER',
  school: 'SCHOOL',
  kinder: 'KINDER',
};

/** El aula de un prospecto que ganó o que empieza su prueba: con lo que ya se sabe, sin volver a escribirlo. */
export function ClientForm({
  lead,
  trial,
  onDone,
  onClose,
}: {
  lead: OpenLead;
  trial: boolean;
  onDone: (next: OpenLead) => void;
  onClose: () => void;
}) {
  const [first = '', ...last] = lead.name.split(' ');
  const [person, setPerson] = useState<ClientInput>({
    trial,
    invite: lead.email !== null,
    first_name: first,
    last_name: last.join(' '),
    email: lead.email ?? '',
  });
  const name = lead.interest ?? lead.name;
  const field = (key: 'first_name' | 'last_name' | 'email') => ({
    value: person[key],
    onChange: (e: { target: { value: string } }) => setPerson({ ...person, [key]: e.target.value }),
  });
  return (
    <InstitutionForm
      institution={null}
      domain={location.hostname.replace(/^admin\./, '')}
      byPath={isByPath()}
      title={trial ? t.trial : t.create}
      start={{
        name,
        slug: suggestSlug(name),
        listed: false,
        level: lead.kind ? levels[lead.kind] : 'SCHOOL',
        contact_email: lead.email ?? '',
        contact_phone: lead.phone ?? '',
      }}
      send={async (input) => onDone(await makeClient(lead.id, { ...input, ...person }))}
      extra={(fields) => (
        <fieldset className="border-line grid gap-4 rounded-xl border p-4">
          <Check
            checked={person.invite}
            onChange={(e) => setPerson({ ...person, invite: e.target.checked })}
          >
            {t.invite}
          </Check>
          {person.invite && (
            <>
              <p className="text-muted">{t.about}</p>
              <Field
                label={texts.invite.firstName}
                maxLength={80}
                error={fields.first_name}
                {...field('first_name')}
              />
              <Field
                label={texts.invite.lastName}
                maxLength={80}
                error={fields.last_name}
                {...field('last_name')}
              />
              <Field
                label={texts.invite.email}
                type="email"
                maxLength={254}
                error={fields.email}
                {...field('email')}
              />
            </>
          )}
        </fieldset>
      )}
      onSaved={() => undefined}
      onClose={onClose}
    />
  );
}
