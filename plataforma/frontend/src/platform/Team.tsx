import { Cancel } from '../ui/Cancel';
import { useDeferredValue, useState } from 'react';

import { PageTitle } from '../ui/PageTitle';
import { Tag } from '../participation/common';
import { useOpening } from '../router';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { csv, download } from '../ui/csv';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Menu } from '../ui/Menu';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Admin, type Team as TeamData, team, type TeamPerson, type TeamRole } from './api';
import { texts } from './texts';

const t = texts.team;
type Showing =
  | { what: 'person'; person: TeamPerson | null }
  | { what: 'role'; role: TeamRole | null }
  | { what: 'phone' | 'suspend'; person: TeamPerson }
  | { what: 'remove'; role: TeamRole };

const stateOf = (p: TeamPerson) =>
  !p.active ? t.suspended : p.invited ? t.invited : p.secure ? t.secure : t.notSecure;

/** Quién entra a administrar NexoSkill, y qué puede hacer cada rol. */
export function Team({ admin }: { admin: Admin }) {
  const [data, error, setData] = useLoad((signal) => team.all(signal), 'team');
  const [showing, setShowing] = useState<Showing | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const search = useDeferredValue(q.trim().toLowerCase());
  const close = () => setShowing(null);
  useOpening(data !== null, () => setShowing({ what: 'person', person: null }));
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-1">
          <PageTitle>{t.title}</PageTitle>
          <p className="text-muted text-lg">{t.about}</p>
        </div>
        <Button
          disabled={data === null}
          onClick={() => setShowing({ what: 'person', person: null })}
        >
          {t.invite}
        </Button>
      </header>
      {sent && (
        <p role="status" className="bg-ok-soft rounded-xl p-4">
          {sent}
        </p>
      )}
      <Loaded value={data} error={error}>
        {({ people, roles, permissions }) => {
          const names = (ids: string[]) =>
            roles
              .filter((r) => ids.includes(r.id))
              .map((r) => r.name)
              .join(', ');
          const found = people.filter((p) =>
            `${p.name} ${p.email} ${names(p.role_ids)}`.toLowerCase().includes(search),
          );
          return (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-0 flex-1 sm:max-w-sm">
                  <Field
                    label={t.search}
                    type="search"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                  />
                </div>
                <Button
                  look="plain"
                  onClick={() =>
                    download(
                      'equipo.csv',
                      csv([
                        [t.name, t.email, t.role, t.state],
                        ...found.map((p) => [
                          p.name,
                          p.email,
                          names(p.role_ids) || t.noRole,
                          stateOf(p),
                        ]),
                      ]),
                    )
                  }
                >
                  {t.excel}
                </Button>
              </div>
              <ul className="sheet divide-line divide-y">
                {found.map((p) => (
                  <li
                    key={p.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto]"
                  >
                    <span className="grid">
                      <strong className="break-words">
                        {p.name}
                        {p.id === admin.id && ` ${t.you}`}
                      </strong>
                      <span className="text-muted break-all">{p.email}</span>
                    </span>
                    <span className="max-sm:col-start-1 max-sm:row-start-2">
                      {names(p.role_ids) || t.noRole}
                    </span>
                    <span className="max-sm:col-span-2 max-sm:row-start-3">
                      <Tag ok warn={!p.active || !p.secure}>
                        {stateOf(p)}
                      </Tag>
                    </span>
                    <span className="col-start-2 row-start-1 flex items-center gap-1 sm:col-start-4">
                      <Button
                        look="plain"
                        onClick={() => setShowing({ what: 'person', person: p })}
                      >
                        {t.edit}
                      </Button>
                      <Menu
                        label={t.more(p.name)}
                        actions={[
                          ...(p.active
                            ? [
                                {
                                  label: t.sendLink,
                                  run: () =>
                                    void team.inviteAgain(p.id).then(
                                      (next) => {
                                        setData(next);
                                        setSent(t.linkSent(p.email));
                                      },
                                      (e: unknown) =>
                                        setSent(e instanceof Error ? e.message : null),
                                    ),
                                },
                              ]
                            : []),
                          ...(p.secure
                            ? [
                                {
                                  label: t.phone,
                                  run: () => setShowing({ what: 'phone', person: p }),
                                },
                              ]
                            : []),
                          ...(p.id === admin.id
                            ? []
                            : [
                                {
                                  label: p.active ? t.suspend : t.reactivate,
                                  run: () => setShowing({ what: 'suspend', person: p }),
                                },
                              ]),
                        ]}
                      />
                    </span>
                  </li>
                ))}
              </ul>
              {found.length === 0 && <p>{t.nobody}</p>}
              <section className="grid gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-2xl font-bold">{t.roles}</h2>
                  <Button look="plain" onClick={() => setShowing({ what: 'role', role: null })}>
                    {t.newRole}
                  </Button>
                </div>
                <ul className="sheet divide-line divide-y">
                  {roles.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-3 py-3">
                      <span className="grid min-w-0">
                        <strong className="break-words">{r.name}</strong>
                        <span className="text-muted">
                          {r.owner
                            ? t.ownerCan
                            : r.permissions.map((p) => permissions[p]).join('. ')}
                        </span>
                      </span>
                      {!r.owner && (
                        <span className="flex shrink-0 items-center gap-1">
                          <Button
                            look="plain"
                            aria-label={t.editRole(r.name)}
                            onClick={() => setShowing({ what: 'role', role: r })}
                          >
                            {t.edit}
                          </Button>
                          <Menu
                            label={t.more(r.name)}
                            actions={[
                              {
                                label: t.remove,
                                run: () => setShowing({ what: 'remove', role: r }),
                              },
                            ]}
                          />
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
              {showing?.what === 'person' && (
                <PersonForm
                  person={showing.person}
                  roles={roles}
                  onDone={(next) => {
                    setData(next);
                    close();
                  }}
                  onSent={(email) => setSent(t.linkSent(email))}
                  onClose={close}
                />
              )}
              {showing?.what === 'role' && (
                <RoleForm
                  role={showing.role}
                  permissions={permissions}
                  mine={admin.permissions}
                  onDone={(next) => {
                    setData(next);
                    close();
                  }}
                  onClose={close}
                />
              )}
              {showing?.what === 'phone' && (
                <Confirm
                  title={t.phoneAsk(showing.person.name)}
                  detail={t.phoneAbout}
                  action={t.phone}
                  onConfirm={async () => setData(await team.forgetPhone(showing.person.id))}
                  onClose={close}
                />
              )}
              {showing?.what === 'suspend' && (
                <Confirm
                  title={
                    showing.person.active
                      ? t.suspendAsk(showing.person.name)
                      : t.reactivateAsk(showing.person.name)
                  }
                  detail={showing.person.active ? t.suspendAbout : t.reactivateAbout}
                  action={showing.person.active ? t.suspend : t.reactivate}
                  onConfirm={async () =>
                    setData(
                      await team.update(showing.person.id, {
                        name: showing.person.name,
                        role_ids: showing.person.role_ids,
                        active: !showing.person.active,
                      }),
                    )
                  }
                  onClose={close}
                />
              )}
              {showing?.what === 'remove' && (
                <Confirm
                  title={t.removeAsk(showing.role.name)}
                  detail={t.removeAbout}
                  action={t.remove}
                  onConfirm={async () => setData(await team.removeRole(showing.role.id))}
                  onClose={close}
                />
              )}
            </>
          );
        }}
      </Loaded>
    </section>
  );
}

function PersonForm({
  person,
  roles,
  onDone,
  onSent,
  onClose,
}: {
  person: TeamPerson | null;
  roles: TeamRole[];
  onDone: (next: TeamData) => void;
  onSent: (email: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(person?.name ?? '');
  const [email, setEmail] = useState('');
  const [chosen, setChosen] = useState(person?.role_ids ?? []);
  const form = useSubmit(async () => {
    if (person) {
      onDone(await team.update(person.id, { name, role_ids: chosen, active: person.active }));
    } else {
      onDone(await team.invite({ name, email, role_ids: chosen }));
      onSent(email);
    }
  });
  return (
    <Dialog title={person ? t.editPerson(person.name) : t.invite} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {!person && <p className="text-muted">{t.inviteAbout}</p>}
        {(form.message ?? form.fields.active) && (
          <Notice>{form.message ?? form.fields.active}</Notice>
        )}
        <Field
          label={t.name}
          maxLength={120}
          value={name}
          autoFocus
          onChange={(e) => setName(e.target.value)}
          error={form.fields.name}
        />
        {!person && (
          <Field
            label={t.email}
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={form.fields.email}
          />
        )}
        <fieldset className="grid gap-1">
          <legend className="font-semibold">{t.role}</legend>
          {roles.map((r) => (
            <Check
              key={r.id}
              checked={chosen.includes(r.id)}
              onChange={(e) =>
                setChosen(e.target.checked ? [...chosen, r.id] : chosen.filter((id) => id !== r.id))
              }
            >
              {r.name}
            </Check>
          ))}
          {form.fields.role_ids && <p className="text-bad font-semibold">{form.fields.role_ids}</p>}
        </fieldset>
        <Buttons busy={form.busy} action={person ? t.save : t.sendInvite} onClose={onClose} />
      </form>
    </Dialog>
  );
}

function RoleForm({
  role,
  permissions,
  mine,
  onDone,
  onClose,
}: {
  role: TeamRole | null;
  permissions: Record<string, string>;
  mine: string[];
  onDone: (next: TeamData) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(role?.name ?? '');
  const [chosen, setChosen] = useState(role?.permissions ?? []);
  const form = useSubmit(async () => {
    onDone(await team.saveRole(role?.id ?? null, { name, permissions: chosen }));
  });
  const wrong = Object.entries(form.fields).find(([key]) => key.startsWith('permissions'))?.[1];
  return (
    <Dialog title={role ? t.editRole(role.name) : t.newRole} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.roleName}
          maxLength={60}
          value={name}
          autoFocus
          onChange={(e) => setName(e.target.value)}
          error={form.fields.name}
        />
        <fieldset className="grid gap-1">
          <legend className="font-semibold">{t.can}</legend>
          {Object.entries(permissions).map(([key, text]) => (
            <Check
              key={key}
              checked={chosen.includes(key)}
              disabled={!mine.includes(key)}
              onChange={(e) =>
                setChosen(e.target.checked ? [...chosen, key] : chosen.filter((p) => p !== key))
              }
            >
              {text}
            </Check>
          ))}
          {wrong && <p className="text-bad font-semibold">{wrong}</p>}
        </fieldset>
        <Buttons busy={form.busy} action={t.save} onClose={onClose} />
      </form>
    </Dialog>
  );
}

function Buttons({
  busy,
  action,
  onClose,
}: {
  busy: boolean;
  action: string;
  onClose: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-3">
      <Button type="submit" disabled={busy}>
        {action}
      </Button>
      <Cancel onClose={onClose}>{texts.cancel}</Cancel>
    </div>
  );
}
