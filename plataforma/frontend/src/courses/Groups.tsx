import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { Pencil, Trash2, Users, X } from 'lucide-react';
import { MenuTitle, PageActions, PageNote } from '../ui/PageTitle';
import { useEffect, useState } from 'react';

import { asApiError } from '../http';
import { Classrooms } from '../kids/Classrooms';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { type AddResult, type Group, groups, type Person } from './api';
import { useByHand, usePaying } from './people/ByHand';
import { PersonPicker } from './PersonPicker';
import { texts } from './texts';
import { useSay } from '../template';

const t = texts.groups;

type Open = { kind: 'name'; group: Group | null } | { kind: 'members' | 'delete'; group: Group };

export function Groups() {
  const say = useSay();
  const [list, setList] = useState<Group[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((n) => n + 1);

  useEffect(() => {
    const controller = new AbortController();
    groups.list(controller.signal).then(setList, (e: unknown) => {
      if (!controller.signal.aborted) setError(asApiError(e).message);
    });
    return () => controller.abort();
  }, [version]);

  const add = <Button onClick={() => setOpen({ kind: 'name', group: null })}>{t.create}</Button>;
  return (
    <section className="grid gap-6">
      <MenuTitle>{t.title}</MenuTitle>
      <PageNote>{t.detail}</PageNote>
      <PageActions>{add}</PageActions>
      <Classrooms />
      {error && <Notice>{error}</Notice>}
      {list === null ? (
        !error && <p role="status">{texts.loading}</p>
      ) : list.length === 0 ? (
        <Empty action={add}>{t.empty}</Empty>
      ) : (
        <ul className="sheet divide-line divide-y">
          {list.map((g) => (
            <li
              key={g.id}
              className="grid items-center gap-x-8 gap-y-2 py-4 sm:grid-cols-[1fr_1fr_auto]"
            >
              <div className="min-w-0">
                <h2 className="text-xl font-bold break-words">{g.name}</h2>
                <p className="text-muted">{say(t.members(g.members))}</p>
              </div>
              <p className="text-muted break-words">
                {g.courses.length === 0
                  ? t.noCourses
                  : `${t.courses} ${g.courses.map((c) => c.title).join(', ')}`}
              </p>
              <div className="flex flex-wrap items-center gap-1">
                <Button look="plain" onClick={() => setOpen({ kind: 'members', group: g })}>
                  <Users aria-hidden="true" className="-ml-1 inline size-5" /> {say(t.manage)}
                </Button>
                <button
                  type="button"
                  aria-label={`${t.rename}: ${g.name}`}
                  onClick={() => setOpen({ kind: 'name', group: g })}
                  className="hover:bg-soft grid size-11 place-items-center rounded-full"
                >
                  <Pencil aria-hidden="true" className="size-5" />
                </button>
                <button
                  type="button"
                  aria-label={`${t.delete}: ${g.name}`}
                  onClick={() => setOpen({ kind: 'delete', group: g })}
                  className="hover:bg-soft grid size-11 place-items-center rounded-full"
                >
                  <Trash2 aria-hidden="true" className="size-5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {open?.kind === 'name' && (
        <GroupName
          group={open.group}
          onSaved={() => {
            setOpen(null);
            refresh();
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'delete' && (
        <Confirm
          title={`${t.delete}: ${open.group.name}`}
          detail={say(t.deleteDetail)}
          action={texts.confirm}
          onConfirm={async () => {
            await groups.remove(open.group.id);
            refresh();
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === 'members' && (
        <Members
          group={open.group}
          onClose={() => {
            setOpen(null);
            refresh();
          }}
        />
      )}
    </section>
  );
}

function GroupName({
  group,
  onSaved,
  onClose,
}: {
  group: Group | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(group?.name ?? '');
  const form = useSubmit(async () => {
    await (group ? groups.rename(group.id, name) : groups.create(name));
    onSaved();
  });
  return (
    <Dialog title={group ? t.rename : t.create} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.name}
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          error={form.fields.name}
          autoFocus
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {texts.save}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}

function Members({ group, onClose }: { group: Group; onClose: () => void }) {
  const say = useSay();
  const [members, setMembers] = useState<Person[] | null>(null);
  const [list, setList] = useState('');
  const [result, setResult] = useState<AddResult | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    void groups.members(group.id).then(setMembers);
  }, [group.id, version]);

  // Quien entra a la sección entra a sus cursos, también a los que se pagan por partes
  const paid = group.courses.filter((c) => c.in_parts === 'PARTS');
  const [paying, payFields] = usePaying(
    group.courses.some((c) => c.in_parts === 'MODULES') ? 'MODULES' : null,
  );
  const [ask, asking] = useByHand(
    paid[0]?.in_parts,
    paid.length === 1 ? paid[0]?.id : undefined,
    paid.map((c) => c.title),
  );
  const add = useSubmit(async () => {
    setResult(await groups.add(group.id, { list, ...paying }));
    setList('');
    setVersion((n) => n + 1);
  });

  return (
    <Dialog title={group.name} onClose={onClose}>
      <div className="grid gap-5">
        {payFields}
        <PersonPicker
          role="STUDENT"
          label={texts.people.search}
          exclude={members?.map((m) => m.id) ?? []}
          action={texts.people.addOne}
          onPick={(p) =>
            ask(
              () =>
                void groups.add(group.id, { student_ids: [p.id], ...paying }).then((r) => {
                  setResult(r);
                  setVersion((n) => n + 1);
                }),
              p,
            )
          }
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(add.run);
          }}
          className="grid gap-2"
          noValidate
        >
          <label className="grid gap-1">
            <span className="font-semibold">{texts.people.paste}</span>
            <textarea
              value={list}
              rows={3}
              onChange={(e) => setList(e.target.value)}
              className="border-muted bg-surface rounded-xl border px-4 py-3"
            />
          </label>
          <Button
            type="submit"
            look="plain"
            disabled={add.busy || list.trim() === ''}
            className="justify-self-start"
          >
            {texts.people.addList}
          </Button>
        </form>
        <p role="status" className={result ? 'text-ok font-semibold' : 'sr-only'}>
          {result && say(texts.people.added(result.added))}
        </p>
        {result && result.unknown.length > 0 && (
          <p className="bg-warn-soft text-warn rounded-xl p-3 break-all">
            {say(texts.people.unknown)} {result.unknown.join(', ')}
          </p>
        )}
        {members === null ? (
          <p role="status">{texts.loading}</p>
        ) : (
          <ul className="border-line divide-line max-h-80 divide-y overflow-y-auto rounded-xl border">
            {members.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 px-4 py-2">
                <span className="min-w-0 break-words">
                  {m.last_name}, {m.first_name}
                </span>
                <button
                  type="button"
                  aria-label={t.removeMember(`${m.first_name} ${m.last_name}`)}
                  className="hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full"
                  onClick={() =>
                    void groups.removeMember(group.id, m.id).then(() => setVersion((n) => n + 1))
                  }
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {asking}
    </Dialog>
  );
}
