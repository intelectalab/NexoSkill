import { useState } from 'react';

import { phoneCountry } from '../../countries';
import { useMay } from '../../permissions';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Notice } from '../../ui/Notice';
import { useSubmit } from '../../ui/useSubmit';
import { Link } from '../../ui/Link';
import { useLoad } from '../../ui/useLoad';
import { useSay } from '../../template';
import { type AccessKey, api, type OwnFieldsPage, type Person } from '../api';
import { texts } from '../texts';
import { Authorization } from './Authorization';
import { Children } from './Children';
import { PersonFields } from './PersonFields';
import { RolePicker } from './RolePicker';
import { SecondRole } from './SecondRole';

const t = texts.person;

/** Todo lo de una persona en un solo lugar: datos, autorización y acceso. */
export function PersonDialog({
  person: initial,
  isNew = false,
  isMe,
  asks,
  onChanged,
  onKey,
  onClose,
}: {
  person: Person;
  asks: OwnFieldsPage | null;
  /** Se acaba de crear: falta agregar a sus alumnos. */
  isNew?: boolean;
  isMe: boolean;
  onChanged: () => void;
  onKey: (access: AccessKey) => void;
  onClose: () => void;
}) {
  const [person, setPerson] = useState(initial);
  const [where] = useLoad((signal) => api.personCourses(initial.id, signal), initial.id);
  const [notice, setNotice] = useState<string | null>(
    isNew ? texts.family.created(initial.email ?? '') : null,
  );
  const [input, setInput] = useState({
    first_name: initial.first_name,
    last_name: initial.last_name,
    email: initial.email ?? '',
    code: initial.code ?? '',
    birth_date: initial.birth_date ?? '',
    phone: initial.phone ?? '',
    phone_country: phoneCountry(initial.phone, initial.phone_full),
    document_type: initial.document_type ?? 'DNI',
    document_number: initial.document_number ?? '',
    own: initial.own,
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

  const say = useSay();
  const setsRoles = useMay('roles.manage');
  const studies = person.role === 'STUDENT' || person.roles?.some((r) => r.role === 'STUDENT');
  const suspended = person.status === 'SUSPENDED';
  const problem = details.message ?? access.message ?? phone.message ?? status.message;

  return (
    <Dialog title={`${person.first_name} ${person.last_name}`} onClose={onClose}>
      <div className="grid gap-6">
        <p role="status" className={notice ? 'text-ok font-semibold' : 'sr-only'}>
          {notice}
        </p>
        {problem && <Notice>{problem}</Notice>}

        {studies && (person.needs_authorization || person.guardian) && (
          <Authorization person={person} onChanged={(next) => changed(next, null)} />
        )}

        {person.role === 'PARENT' && (
          <Children person={person} onChanged={(next) => changed(next, null)} />
        )}

        <form onSubmit={details.onSubmit} className="grid gap-5" noValidate>
          <PersonFields
            role={studies ? 'STUDENT' : person.role}
            staff={person.role !== 'STUDENT'}
            value={input}
            errors={details.fields}
            asks={asks}
            onChange={setInput}
          />
          <Button type="submit" disabled={details.busy} className="justify-self-start">
            {t.save}
          </Button>
        </form>

        {person.role !== 'PARENT' && where !== null && (
          <section className="border-line grid gap-2 border-t pt-5">
            <h3 className="text-xl font-bold">{t.courses}</h3>
            {where.length === 0 ? (
              <p className="text-muted">{t.noCourses}</p>
            ) : (
              <ul className="divide-line grid divide-y">
                {where.map((c) => (
                  <li
                    key={`${c.id}${c.role}`}
                    className="flex flex-wrap items-center justify-between gap-x-4 py-1"
                  >
                    <Link to={`/cursos/${c.id}`} className="min-w-0 py-2 break-words">
                      {c.title}
                    </Link>
                    <span className="text-muted">{say(t.courseRoles[c.role])}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {!isMe && setsRoles && (person.role === 'TEACHER' || person.role === 'COORDINATOR') && (
          <RolePicker key={person.role_id} person={person} onChanged={changed} />
        )}

        {!isMe && setsRoles && person.role !== 'PARENT' && (
          <SecondRole person={person} onChanged={changed} />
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
      </div>
    </Dialog>
  );
}
