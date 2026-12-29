import { useEffect, useState } from 'react';

import { PageActions, PageTitle } from '../../ui/PageTitle';
import { asApiError } from '../../http';
import { useMay } from '../../permissions';
import { useOpening } from '../../router';
import { useFeature, useSay } from '../../template';
import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { Avatar } from '../../ui/Avatar';
import { Notice } from '../../ui/Notice';
import { Status, type Tone } from '../../ui/Status';
import { tabLook, tabRow } from '../../ui/tab';
import { type AccessKey, api, type Me, type Person, type PersonPage, type Role } from '../api';
import { texts } from '../texts';
import { AccessKeyDialog } from './AccessKeyDialog';
import { CreatePerson } from './CreatePerson';
import { ImportStudents } from './ImportStudents';
import { PersonDialog } from './PersonDialog';

const t = texts.people;

type Open =
  | { kind: 'create' | 'import' }
  | { kind: 'person'; person: Person; isNew?: boolean }
  | { kind: 'key'; access: AccessKey };

/** Las personas de un tipo de cuenta o, en «Todas las cuentas», las de todos. */
export function People({
  me,
  start,
  onLeave,
}: {
  me: Me;
  /** Null: todas las cuentas. */
  start: 'STUDENT' | 'TEACHER' | 'PARENT' | null;
  onLeave: () => void;
}) {
  const seesAdmins = useMay('roles.manage');
  const families = useFeature('families');
  const say = useSay();
  const roles: Role[] =
    start !== null
      ? [start]
      : [
          'STUDENT',
          ...(families ? (['PARENT'] as const) : []),
          'TEACHER',
          ...(seesAdmins ? (['COORDINATOR'] as const) : []),
        ];
  const [role, setRole] = useState<Role>(start ?? 'STUDENT');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState(false);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ role: Role; page: PersonPage } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  useOpening(true, (what) => setOpen({ kind: what === 'list' ? 'import' : 'create' }));
  const [, create, one, many] = texts.roles[role];

  useEffect(() => {
    const controller = new AbortController();
    const load = () => {
      api.people(role, query, page, controller.signal, role === 'PARENT' && pending).then(
        (next) => {
          setResult({ role, page: next });
          setError(null);
        },
        (e: unknown) => {
          if (controller.signal.aborted) return;
          const failure = asApiError(e);
          if (failure.status === 401) onLeave();
          else setError(failure.message);
        },
      );
    };
    // Espera a que la persona deje de escribir antes de buscar.
    const timer = setTimeout(load, query === '' ? 0 : 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [role, query, page, pending, version, onLeave]);

  const refresh = () => setVersion((n) => n + 1);
  const close = () => setOpen(null);
  // Al cambiar de pestaña no se muestra la lista anterior como si fuera la nueva.
  const list = result?.role === role ? result.page : null;

  return (
    <section className="grid gap-6">
      <PageTitle>{start === null ? t.users : say(texts.roles[start][0])}</PageTitle>
      {roles.length > 1 && (
        <div role="group" aria-label={t.tabs} className={tabRow}>
          {roles.map((value) => (
            <button
              key={value}
              type="button"
              className={tabLook(value === role)}
              aria-pressed={value === role}
              onClick={() => {
                setRole(value);
                setPage(1);
                setNotice(null);
              }}
            >
              {say(texts.roles[value][0])}
            </button>
          ))}
        </div>
      )}
      <PageActions>
        {role === 'STUDENT' && (
          <Button look="plain" onClick={() => setOpen({ kind: 'import' })}>
            {t.import}
          </Button>
        )}
        <Button onClick={() => setOpen({ kind: 'create' })}>{say(create)}</Button>
      </PageActions>
      <div className="tools">
        <div>
          <Field
            label={role === 'PARENT' ? t.searchFamily : t.search}
            type="search"
            value={query}
            maxLength={100}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      {role === 'PARENT' && (
        <Check
          checked={pending}
          onChange={(e) => {
            setPending(e.target.checked);
            setPage(1);
          }}
        >
          {t.onlyToConfirm}
        </Check>
      )}

      <p role="status" className={notice ? 'text-ok font-semibold' : 'sr-only'}>
        {notice}
      </p>
      {error !== null && (
        <div className="grid justify-items-start gap-3">
          <Notice>{error}</Notice>
          <Button look="plain" onClick={refresh}>
            {texts.retry}
          </Button>
        </div>
      )}
      <p role="status" className="text-muted">
        {list === null
          ? error === null && texts.loading
          : list.meta.total > 0
            ? `${String(list.meta.total)} ${list.meta.total === 1 ? one : many}`
            : query === ''
              ? pending && role === 'PARENT'
                ? t.noneToConfirm
                : t.empty
              : t.noResults}
      </p>

      {list !== null && list.data.length > 0 && (
        <ul className="sheet divide-line divide-y">
          {list.data.map((person) => (
            <li
              key={person.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
            >
              <Avatar first={person.first_name} last={person.last_name} />
              <div className="min-w-0 flex-1 basis-56">
                <h2 className="text-lg font-semibold break-words">
                  {person.last_name}, {person.first_name}
                </h2>
                <p className="text-muted break-all">
                  {[
                    person.code,
                    person.email,
                    person.role_name !== texts.roleNames[person.role] && person.role_name,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {person.role === 'PARENT' && (
                  <p className="break-words">
                    {person.children.map((c) => c.name).join(' · ') || t.noChildren}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge person={person} />
                <Button
                  look="plain"
                  aria-label={`${t.open} a ${person.first_name} ${person.last_name}`}
                  onClick={() => setOpen({ kind: 'person', person })}
                >
                  {t.open}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {list !== null && list.meta.pages > 1 && (
        <nav aria-label={t.pages} className="flex flex-wrap items-center gap-3">
          <Button look="plain" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {t.previous}
          </Button>
          <span>{t.page(page, list.meta.pages)}</span>
          <Button look="plain" disabled={page >= list.meta.pages} onClick={() => setPage(page + 1)}>
            {t.next}
          </Button>
        </nav>
      )}

      {open?.kind === 'create' && (
        <CreatePerson
          role={role}
          onSaved={(message, access, person) => {
            // Una cuenta de familia sin alumnos no muestra nada: se agregan enseguida
            const family = person.role === 'PARENT';
            setNotice(family ? null : message);
            setOpen(
              access
                ? { kind: 'key', access }
                : family
                  ? { kind: 'person', person, isNew: true }
                  : null,
            );
            refresh();
          }}
          onClose={close}
        />
      )}
      {open?.kind === 'person' && (
        <PersonDialog
          person={open.person}
          isNew={open.isNew === true}
          isMe={open.person.id === me.id}
          onChanged={refresh}
          onKey={(access) => setOpen({ kind: 'key', access })}
          onClose={close}
        />
      )}
      {open?.kind === 'key' && <AccessKeyDialog access={open.access} onClose={close} />}
      {open?.kind === 'import' && <ImportStudents onLoaded={refresh} onClose={close} />}
    </section>
  );
}

function StatusBadge({ person }: { person: Person }) {
  const [text, tone]: [string, Tone] =
    person.status === 'SUSPENDED'
      ? [t.status.SUSPENDED, 'bad']
      : person.needs_authorization
        ? [t.needsAuthorization, 'bad']
        : person.children.some((c) => !c.confirmed)
          ? [t.toConfirm, 'warn']
          : person.status === 'ACTIVE'
            ? [t.status.ACTIVE, 'ok']
            : [t.status.INVITED, 'plain'];
  return <Status tone={tone}>{text}</Status>;
}
