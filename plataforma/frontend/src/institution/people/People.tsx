import { ArrowUp } from 'lucide-react';
import { useEffect, useState } from 'react';

import { day } from '../../dates';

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
import { csv, download } from '../../ui/csv';
import { Select } from '../../ui/Select';
import { useLoad } from '../../ui/useLoad';
import { useSubmit } from '../../ui/useSubmit';
import {
  type AccessKey,
  api,
  type Me,
  type PeopleFilter,
  type Person,
  type PersonPage,
  type Role,
} from '../api';
import { texts } from '../texts';
import { AccessKeyDialog } from './AccessKeyDialog';
import { CreatePerson } from './CreatePerson';
import { ImportStudents } from './ImportStudents';
import { OwnFieldsDialog } from './OwnFieldsDialog';
import { PersonDialog } from './PersonDialog';
import { roles as rolesApi } from './rolesApi';

const t = texts.people;

type Open =
  | { kind: 'create' | 'import' | 'staff' | 'fields' }
  | { kind: 'person'; person: Person; isNew?: boolean }
  | { kind: 'key'; access: AccessKey };

const NONE: PeopleFilter = {
  role: '',
  role_id: '',
  q: '',
  status: '',
  seen: '',
  since: '',
  own: {},
  pending: false,
  sort: 'name',
  down: false,
};
/** Las columnas de la lista. La primera ocupa más; en el teléfono todo va en renglones. */
const columns =
  'lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.1fr)_minmax(0,2fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1.3fr)]';
const short = (at: string) =>
  new Date(at).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' });
const access = (p: Person) => [p.code, p.email].filter(Boolean).join(' · ');

/** Todas las personas en una sola lista. «Alumnos» o «Docentes» es la misma, con ese filtro puesto. */
export function People({
  me,
  start,
  onLeave,
}: {
  me: Me;
  /** Null: todas. */
  start: 'STUDENT' | 'TEACHER' | 'PARENT' | null;
  onLeave: () => void;
}) {
  const seesAdmins = useMay('roles.manage');
  const setsFields = useMay('institution.manage');
  const families = useFeature('families');
  const say = useSay();
  const roles: Role[] = [
    'STUDENT',
    ...(families ? (['PARENT'] as const) : []),
    'TEACHER',
    ...(seesAdmins ? (['COORDINATOR'] as const) : []),
  ];
  const [filter, setFilter] = useState<PeopleFilter>({ ...NONE, role: start ?? '' });
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [list, setList] = useState<PersonPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [asks, , setAsks] = useLoad((signal) => api.ownFields('people', signal), 'people');
  const [custom] = useLoad(
    (signal) => (seesAdmins ? rolesApi.list(signal) : Promise.resolve(null)),
    'roles',
  );
  useOpening(true, (what) => {
    // Desde «Roles y permisos», quiénes tienen ese
    if (typeof what === 'string' && what.startsWith('role:'))
      return setFilter({ ...NONE, role_id: what.slice(5) });
    setOpen({ kind: what === 'list' ? 'import' : 'create' });
  });
  const { role } = filter;
  const [, create, one, many] = role === '' ? ['', t.add, t.one, t.many] : texts.roles[role];
  const key = JSON.stringify(filter);

  useEffect(() => {
    const controller = new AbortController();
    const load = () => {
      api.people(filter, page, controller.signal).then(
        (next) => {
          setList(next);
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
    const timer = setTimeout(load, filter.q === '' ? 0 : 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el filtro va en su clave
  }, [key, page, version, onLeave]);

  const refresh = () => setVersion((n) => n + 1);
  const close = () => setOpen(null);
  const set = (change: Partial<PeopleFilter>) => {
    setFilter({ ...filter, ...change });
    setPage(1);
    setNotice(null);
  };
  const more =
    filter.role_id !== '' || filter.since !== '' || Object.values(filter.own).some(Boolean);
  const narrowed = more || filter.q !== '' || filter.status !== '' || filter.seen !== '';
  const fields = asks?.data ?? [];

  const save = useSubmit(async () => {
    const { signal } = new AbortController();
    const all: Person[] = [];
    for (let n = 1, pages = 1; n <= pages; n++) {
      const next = await api.people(filter, n, signal, 200);
      all.push(...next.data);
      pages = next.meta.pages;
    }
    const c = t.columns;
    const head = [c.name, c.role, c.access, c.document, c.phone, c.seen, c.since, c.status];
    download(
      t.file,
      csv([
        [...head, ...fields.map((f) => f.name)],
        ...all.map((p) => [
          `${p.last_name}, ${p.first_name}`,
          p.role_name,
          access(p),
          p.document_number ?? '',
          p.phone ?? '',
          p.last_seen_at ? day(p.last_seen_at) : t.never,
          day(p.created_at),
          t.status[p.status],
          ...fields.map((f) => p.own[f.id] ?? ''),
        ]),
      ]),
    );
  });
  const heading = (sort: PeopleFilter['sort'] | null, name: string) =>
    sort === null ? (
      <span key={name}>{name}</span>
    ) : (
      <button
        key={name}
        type="button"
        aria-label={t.sortBy(name)}
        aria-pressed={filter.sort === sort}
        onClick={() => set({ sort, down: filter.sort === sort && !filter.down })}
        className="hover:text-ink aria-pressed:text-ink inline-flex min-h-9 items-center gap-1 text-left font-semibold"
      >
        {name}
        {filter.sort === sort && (
          <ArrowUp aria-hidden="true" className={`size-4 ${filter.down ? 'rotate-180' : ''}`} />
        )}
      </button>
    );

  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <PageTitle>{start === null ? t.users : say(texts.roles[start][0])}</PageTitle>
      <PageActions>
        {setsFields && asks !== null && (
          <Button look="plain" onClick={() => setOpen({ kind: 'fields' })}>
            {t.ownFields}
          </Button>
        )}
        {(role === '' || role === 'STUDENT') && (
          <Button look="plain" onClick={() => setOpen({ kind: 'import' })}>
            {role === '' ? say(texts.import.title) : t.import}
          </Button>
        )}
        {(role === '' || role === 'TEACHER' || role === 'COORDINATOR') && (
          <Button look="plain" onClick={() => setOpen({ kind: 'staff' })}>
            {t.importStaff}
          </Button>
        )}
        <Button onClick={() => setOpen({ kind: 'create' })}>{say(create)}</Button>
      </PageActions>
      <div role="group" aria-label={t.tabs} className={tabRow}>
        {(['', ...roles] as const).map((value) => (
          <button
            key={value}
            type="button"
            className={tabLook(value === role)}
            aria-pressed={value === role}
            onClick={() => set({ role: value, role_id: '', pending: false })}
          >
            {value === '' ? t.all : say(texts.roles[value][0])}
          </button>
        ))}
      </div>
      <div className="tools">
        <Field
          label={role === 'PARENT' ? t.searchFamily : t.search}
          type="search"
          value={filter.q}
          maxLength={100}
          onChange={(e) => set({ q: e.target.value })}
        />
        <Select
          label={t.state}
          options={{ '': t.allStates, ...t.status }}
          value={filter.status}
          onChange={(e) => set({ status: e.target.value as PeopleFilter['status'] })}
        />
        <Select
          label={t.seen}
          options={t.seens}
          value={filter.seen}
          onChange={(e) => set({ seen: e.target.value as PeopleFilter['seen'] })}
        />
      </div>
      <details open={more} className="-mt-3">
        <summary className="text-brand-ink min-h-11 cursor-pointer content-center justify-self-start font-semibold">
          {t.filters}
        </summary>
        <div className="tools pt-2">
          {custom && (
            <Select
              label={t.role}
              options={{
                '': t.allRoles,
                ...Object.fromEntries(
                  custom.data
                    .filter((r) => role === '' || r.base_role === role)
                    .map((r) => [r.id, r.name]),
                ),
              }}
              value={filter.role_id}
              onChange={(e) => set({ role_id: e.target.value })}
            />
          )}
          <Field
            label={t.since}
            type="date"
            value={filter.since}
            onChange={(e) => set({ since: e.target.value })}
          />
          {fields.map((f) =>
            f.kind === 'CHOICE' ? (
              <Select
                key={f.id}
                label={f.name}
                options={{
                  '': t.anyValue,
                  ...Object.fromEntries(f.choices.map((c) => [c, c])),
                }}
                value={filter.own[f.id] ?? ''}
                onChange={(e) => set({ own: { ...filter.own, [f.id]: e.target.value } })}
              />
            ) : (
              <Field
                key={f.id}
                label={f.name}
                type={f.kind === 'DATE' ? 'date' : 'text'}
                value={filter.own[f.id] ?? ''}
                maxLength={100}
                onChange={(e) => set({ own: { ...filter.own, [f.id]: e.target.value } })}
              />
            ),
          )}
        </div>
      </details>

      {role === 'PARENT' && (
        <Check checked={filter.pending} onChange={(e) => set({ pending: e.target.checked })}>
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-muted">
          {list === null
            ? error === null && texts.loading
            : list.meta.total > 0
              ? `${String(list.meta.total)} ${list.meta.total === 1 ? one : many}`
              : filter.pending
                ? t.noneToConfirm
                : narrowed
                  ? t.noResults
                  : t.empty}
        </p>
        <div className="flex flex-wrap gap-2.5">
          {narrowed && (
            <Button look="plain" onClick={() => set({ ...NONE, role })}>
              {t.clear}
            </Button>
          )}
          {list !== null && list.meta.total > 0 && (
            <Button look="plain" disabled={save.busy} onClick={save.run}>
              {save.busy ? t.downloading : t.download}
            </Button>
          )}
        </div>
      </div>
      {save.message && <Notice>{save.message}</Notice>}

      {list !== null && list.data.length > 0 && (
        <div className="sheet">
          <div
            className={`text-muted border-line hidden items-center gap-4 border-b px-6 py-1 text-[0.9375rem] lg:grid ${columns}`}
          >
            {heading('name', t.columns.name)}
            {heading(null, t.columns.role)}
            {heading(null, t.columns.access)}
            {heading(null, t.columns.document)}
            {heading(null, t.columns.phone)}
            {heading('seen', t.columns.seen)}
            {heading('status', t.columns.status)}
          </div>
          <ul className="divide-line divide-y">
            {list.data.map((person) => (
              <li key={person.id}>
                <button
                  type="button"
                  aria-label={`${t.open} a ${person.first_name} ${person.last_name}`}
                  onClick={() => setOpen({ kind: 'person', person })}
                  className={`hover:bg-soft grid w-full items-center gap-x-4 gap-y-1 px-3 py-3 text-left ${columns}`}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Avatar first={person.first_name} last={person.last_name} />
                    <span className="grid min-w-0">
                      <span className="font-semibold break-words">
                        {person.last_name}, {person.first_name}
                      </span>
                      {person.role === 'PARENT' && (
                        <span className="text-muted text-[0.9375rem] break-words">
                          {person.children.map((c) => c.name).join(' · ') || t.noChildren}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="break-words">{say(person.role_name)}</span>
                  <span className="text-muted break-all">{access(person)}</span>
                  <span className={person.document_number ? '' : 'text-muted max-lg:hidden'}>
                    {person.document_number ?? '—'}
                  </span>
                  <span className={person.phone ? '' : 'text-muted max-lg:hidden'}>
                    {person.phone ?? '—'}
                  </span>
                  <span className="text-muted">
                    <span className="lg:hidden">{t.columns.seen}: </span>
                    {person.last_seen_at ? short(person.last_seen_at) : t.never}
                  </span>
                  <span>
                    <StatusBadge person={person} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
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
          role={role === '' ? 'STUDENT' : role}
          roles={role === '' ? roles : [role]}
          asks={asks}
          onSaved={(message, key, person) => {
            // Una cuenta de familia sin alumnos no muestra nada: se agregan enseguida
            const family = person.role === 'PARENT';
            setNotice(family ? null : message);
            setOpen(
              key
                ? { kind: 'key', access: key }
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
          asks={asks}
          onChanged={refresh}
          onKey={(key) => setOpen({ kind: 'key', access: key })}
          onClose={close}
        />
      )}
      {open?.kind === 'key' && <AccessKeyDialog access={open.access} onClose={close} />}
      {(open?.kind === 'import' || open?.kind === 'staff') && (
        <ImportStudents
          staff={open.kind === 'staff'}
          minors={asks?.asks_birth_date !== false}
          onLoaded={refresh}
          onClose={close}
        />
      )}
      {open?.kind === 'fields' && asks !== null && (
        <OwnFieldsDialog
          about="people"
          page={asks}
          onSaved={(next) => {
            setAsks(next);
            close();
            refresh();
          }}
          onClose={close}
        />
      )}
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
