import { Cancel } from '../../ui/Cancel';
import { Plus } from 'lucide-react';
import { PageNote, PageTitle } from '../../ui/PageTitle';
import { useState } from 'react';

import type { Permission } from '../../permissions';
import { navigate } from '../../router';
import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Confirm } from '../../ui/Confirm';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { Loaded } from '../../ui/Loaded';
import { Notice } from '../../ui/Notice';
import { useLoad } from '../../ui/useLoad';
import { useSubmit } from '../../ui/useSubmit';
import { texts as common } from '../texts';
import { type PermissionInfo, type RoleInfo, type RolesPage, roles } from './rolesApi';
import { texts } from './rolesTexts';

const t = texts.roles;
type Kind = 'TEACHER' | 'COORDINATOR';

const forKind = (all: PermissionInfo[], kind: string) =>
  kind === 'COORDINATOR'
    ? all
    : kind === 'TEACHER'
      ? all.filter((p) => !p.only_administrators)
      : [];

/** «Cursos 7 de 9 · Ventas 0 de 1»: dónde está recortado. */
const byGroup = (options: PermissionInfo[], role: RoleInfo) =>
  [...new Set(options.map((p) => p.group))]
    .map((group) => {
      const all = options.filter((p) => p.group === group);
      return t.group(
        group,
        all.filter((p) => role.permissions.includes(p.code)).length,
        all.length,
      );
    })
    .join(' · ');

export function Roles() {
  const [page, error, setPage] = useLoad((signal) => roles.list(signal), 'roles');
  const [open, setOpen] = useState<RoleInfo | 'new' | null>(null);
  const [removing, setRemoving] = useState<RoleInfo | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  return (
    <section className="grid gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid flex-1 basis-72 gap-2">
          <PageTitle>{t.title}</PageTitle>
          <PageNote>{t.detail}</PageNote>
        </div>
        <Button onClick={() => setOpen('new')}>
          <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.create}
        </Button>
      </header>
      <p role="status" className={notice ? 'text-ok font-semibold' : 'sr-only'}>
        {notice}
      </p>
      <Loaded value={page} error={error}>
        {({ data, permissions }) => (
          <ul className="sheet divide-line divide-y">
            {data.map((role) => {
              const of = forKind(permissions, role.base_role).length;
              return (
                <li key={role.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-2 py-4">
                  <div className="min-w-0 flex-1 basis-60">
                    <h2 className="text-lg font-bold break-words">{role.name}</h2>
                    <p className="text-muted">
                      {[
                        !role.system && t.kinds[role.base_role],
                        of > 0 && t.count(role.permissions.length, of),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {of > 0 && role.permissions.length < of && (
                      <p className="text-muted text-[0.9375rem]">
                        {byGroup(forKind(permissions, role.base_role), role)}
                      </p>
                    )}
                    {(role.locked || role.mine) && (
                      <p className="text-muted text-[0.9375rem]">
                        {!role.locked
                          ? t.mine
                          : role.base_role === 'COORDINATOR'
                            ? t.lockedAdmin
                            : t.lockedOther}
                      </p>
                    )}
                  </div>
                  {role.people > 0 ? (
                    <button
                      type="button"
                      aria-label={`${t.people(role.people)}: ${role.name}`}
                      onClick={() => navigate('/usuarios', { open: `role:${role.id}` })}
                      className="text-brand-ink min-h-11 font-semibold underline"
                    >
                      {t.people(role.people)}
                    </button>
                  ) : (
                    <span className="text-muted">{t.people(0)}</span>
                  )}
                  {!role.locked && !role.mine && (
                    <Button
                      look="plain"
                      aria-label={`${t.change}: ${role.name}`}
                      onClick={() => setOpen(role)}
                    >
                      {t.change}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Loaded>
      {open !== null && page !== null && (
        <RoleForm
          role={open === 'new' ? null : open}
          catalog={page.permissions}
          onSaved={(next) => {
            setPage(next);
            setNotice(t.saved);
            setOpen(null);
          }}
          onRemove={(role) => {
            setOpen(null);
            setRemoving(role);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {removing && (
        <Confirm
          title={t.removeTitle(removing.name)}
          detail={t.removeDetail}
          action={t.remove}
          onConfirm={async () => {
            setPage(await roles.remove(removing.id));
            setNotice(null);
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  );
}

function RoleForm({
  role,
  catalog,
  onSaved,
  onRemove,
  onClose,
}: {
  role: RoleInfo | null;
  catalog: PermissionInfo[];
  onSaved: (next: RolesPage) => void;
  onRemove: (role: RoleInfo) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(role?.name ?? '');
  const [kind, setKind] = useState<Kind>(
    role?.base_role === 'COORDINATOR' ? 'COORDINATOR' : 'TEACHER',
  );
  const options = forKind(catalog, kind);
  const [chosen, setChosen] = useState<Permission[]>(
    role?.permissions ?? options.map((p) => p.code),
  );
  const granted = options.filter((p) => chosen.includes(p.code)).map((p) => p.code);
  const form = useSubmit(async () => {
    onSaved(
      await (role === null
        ? roles.create(name, kind, granted)
        : roles.update(role.id, name, granted)),
    );
  });
  const full = granted.length === options.length;
  return (
    <Dialog title={role === null ? t.create : t.editTitle(role.name)} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-6" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        {!role?.system && (
          <Field
            label={t.name}
            hint={t.nameHint}
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            error={form.fields.name}
          />
        )}
        {role === null && (
          <fieldset className="grid gap-2">
            <legend className="font-semibold">{t.kind}</legend>
            <p className="text-muted">{t.kindHint}</p>
            {(['TEACHER', 'COORDINATOR'] as const).map((value) => (
              <label key={value} className="flex min-h-11 items-start gap-3">
                <input
                  type="radio"
                  name="kind"
                  checked={kind === value}
                  onChange={() => {
                    setKind(value);
                    setChosen(forKind(catalog, value).map((p) => p.code));
                  }}
                  className="accent-brand mt-0.5 size-6 shrink-0"
                />
                <span>{t.kindDetail[value]}</span>
              </label>
            ))}
          </fieldset>
        )}
        <Button
          look="plain"
          className="justify-self-start"
          onClick={() => setChosen(full ? [] : options.map((p) => p.code))}
        >
          {full ? t.none : t.all}
        </Button>
        {[...new Set(options.map((p) => p.group))].map((group) => (
          <fieldset key={group} className="grid gap-1">
            <legend className="mb-1 text-lg font-bold">{group}</legend>
            {options
              .filter((p) => p.group === group)
              .map((p) => (
                <Check
                  key={p.code}
                  checked={chosen.includes(p.code)}
                  onChange={(e) =>
                    setChosen(
                      e.target.checked ? [...chosen, p.code] : chosen.filter((c) => c !== p.code),
                    )
                  }
                >
                  {p.label}
                </Check>
              ))}
          </fieldset>
        ))}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.save}
          </Button>
          {role !== null && !role.system && role.people === 0 && (
            <Button look="plain" onClick={() => onRemove(role)}>
              {t.remove}
            </Button>
          )}
          <Cancel onClose={onClose}>{common.cancel}</Cancel>
        </div>
        {role !== null && !role.system && role.people > 0 && (
          <p className="text-muted">{t.inUse}</p>
        )}
      </form>
    </Dialog>
  );
}
