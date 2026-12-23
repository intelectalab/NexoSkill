import { useState } from 'react';

import { useMay } from '../../permissions';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Notice } from '../../ui/Notice';
import { useSubmit } from '../../ui/useSubmit';
import { type AccessKey, api, type Person } from '../api';
import { texts } from '../texts';
import { Authorization } from './Authorization';
import { Children } from './Children';
import { PersonFields } from './PersonFields';
import { RolePicker } from './RolePicker';

const t = texts.person;

/** Todo lo de una persona en un solo lugar: datos, autorización y acceso. */
export function PersonDialog({
  person: initial,
  isNew = false,
  isMe,
  onChanged,
  onKey,
  onClose,
}: {
  person: Person;
  /** Se acaba de crear: falta agregar a sus alumnos. */
  isNew?: boolean;
  isMe: boolean;
  onChanged: () => void;
  onKey: (access: AccessKey) => void;
  onClose: () => void;
}) {
  const [person, setPerson] = useState(initial);
  const [notice, setNotice] = useState<string | null>(
    isNew ? texts.family.created(initial.email ?? '') : null,
  );
  const [input, setInput] = useState({
    first_name: initial.first_name,
    last_name: initial.last_name,
    email: initial.email ?? '',
    code: initial.code ?? '',
    birth_date: initial.birth_date ?? '',
  });

  const changed = (next: Person, message: string | null) => {
    setPerson(next);
    setNotice(message);
    onChanged();
  };
  const details = useSubmit(async () => {
    setNotice(null);
    changed(await api.update(person.id, input), t.saved);
  });
  const access = useSubmit(async () => {
    setNotice(null);
    const key = await api.renewAccess(person.id);
    if (key !== null) {
      onKey({ name: `${person.first_name} ${person.last_name}`, code: person.code, key });
    } else setNotice(t.linkSent(person.email ?? ''));
  });
  const phone = useSubmit(async () => {
    setNotice(null);
    await api.forgetPhone(person.id);
    setNotice(t.linkSent(person.email ?? ''));
  });
  const status = useSubmit(async () => {
    setNotice(null);
    const action = person.status === 'SUSPENDED' ? 'reactivate' : 'suspend';
    changed(await api.changeStatus(person.id, action), null);
  });

  const setsRoles = useMay('roles.manage');
  const suspended = person.status === 'SUSPENDED';
  const problem = details.message ?? access.message ?? phone.message ?? status.message;

  return (
    <Dialog title={`${person.first_name} ${person.last_name}`} onClose={onClose}>
      <div className="grid gap-6">
        <p role="status" className={notice ? 'text-ok font-semibold' : 'sr-only'}>
          {notice}
        </p>
        {problem && <Notice>{problem}</Notice>}

        {person.role === 'STUDENT' && (person.needs_authorization || person.guardian) && (
          <Authorization person={person} onChanged={(next) => changed(next, null)} />
        )}

        {person.role === 'PARENT' && (
          <Children person={person} onChanged={(next) => changed(next, null)} />
        )}

        <form onSubmit={details.onSubmit} className="grid gap-5" noValidate>
          <PersonFields
            role={person.role}
            value={input}
            errors={details.fields}
            onChange={setInput}
          />
          <Button type="submit" disabled={details.busy} className="justify-self-start">
            {t.save}
          </Button>
        </form>

        {!isMe && setsRoles && (person.role === 'TEACHER' || person.role === 'COORDINATOR') && (
          <RolePicker key={person.role_id} person={person} onChanged={changed} />
        )}

        {!isMe && (
          <section className="border-line grid justify-items-start gap-3 border-t pt-5">
            <h3 className="text-xl font-bold">{t.access}</h3>
            {!suspended && !person.needs_authorization && (
              <>
                <Button look="plain" disabled={access.busy} onClick={access.run}>
                  {person.email === null
                    ? t.newKey
                    : person.status === 'INVITED'
                      ? t.sendInvitation
                      : t.sendLink}
                </Button>
                {person.email === null && person.status === 'ACTIVE' && (
                  <p className="text-muted">{t.newKeyWarning}</p>
                )}
              </>
            )}
            {person.role === 'COORDINATOR' && person.status === 'ACTIVE' && (
              <>
                <Button look="plain" disabled={phone.busy} onClick={phone.run}>
                  {t.forgetPhone}
                </Button>
                <p className="text-muted">{t.forgetPhoneDetail}</p>
              </>
            )}
            <Button look="plain" disabled={status.busy} onClick={status.run}>
              {suspended ? t.reactivate : t.suspend}
            </Button>
            {!suspended && <p className="text-muted">{t.suspendDetail}</p>}
          </section>
        )}
        <Button look="plain" onClick={onClose}>
          {texts.close}
        </Button>
      </div>
    </Dialog>
  );
}
