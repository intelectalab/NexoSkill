import { Empty } from '../ui/Empty';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { phoneCountry } from '../countries';
import { dayOf, plainDay, shortDay } from '../dates';
import { Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { PhoneField } from '../ui/PhoneField';
import { RichText } from '../ui/RichText';
import { Select } from '../ui/Select';
import { TextEditor } from '../ui/TextEditor';
import { useSubmit } from '../ui/useSubmit';
import type { Contact, LeadsApi, OpenLead, Proposal, ProposalStatus, Task, TaskKind } from './api';
import { Form } from './Form';
import { soles } from './look';
import { Icon } from './Panels';
import { texts as t } from './texts';

interface Part {
  lead: OpenLead;
  api: LeadsApi;
  onSaved: (next: OpenLead) => void;
}

/** Una lista de la ficha: cada renglón se cambia o se quita, y al final se agrega otro. */
export function Rows<T extends { id: string }>({
  items,
  none,
  add,
  nameOf,
  show,
  form,
  remove,
}: {
  items: T[];
  none: string;
  add: string;
  nameOf: (item: T) => string;
  show: (item: T) => ReactNode;
  form: (item: T | null, onClose: () => void) => ReactNode;
  remove: (item: T) => Promise<void>;
}) {
  const [editing, setEditing] = useState<T | 'new' | null>(null);
  const [removing, setRemoving] = useState<T | null>(null);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {items.length === 0 && <Empty>{none}</Empty>}
      {items.length > 0 && (
        <ul className="sheet divide-line divide-y">
          {items.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-2 py-2">
              <div className="min-w-0 flex-1 py-2">{show(item)}</div>
              <span className="flex">
                <Icon label={t.edit(nameOf(item))} run={() => setEditing(item)}>
                  <Pencil aria-hidden="true" className="size-5" />
                </Icon>
                <Icon label={t.drop(nameOf(item))} run={() => setRemoving(item)}>
                  <Trash2 aria-hidden="true" className="size-5" />
                </Icon>
              </span>
            </li>
          ))}
        </ul>
      )}
      <Button look="plain" className="justify-self-start" onClick={() => setEditing('new')}>
        <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {add}
      </Button>
      {editing !== null && form(editing === 'new' ? null : editing, () => setEditing(null))}
      {removing && (
        <Confirm
          title={t.dropAsk(nameOf(removing))}
          detail={t.dropAbout}
          action={t.dropDo}
          onConfirm={() => remove(removing)}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
}

export type ContactDraft = Record<'name' | 'job' | 'email' | 'phone', string> & {
  part?: string;
  phone_country?: string;
};
/** De quién son los contactos: de un prospecto o de un cliente. */
interface ContactBook<T> {
  save: (id: string | null, draft: ContactDraft) => Promise<T>;
  drop: (id: string) => Promise<T>;
  onSaved: (next: T) => void;
  /** Se anota quién decide y quién solo gestiona. */
  parts?: boolean;
}

export function Contacts<T>({ items, ...book }: ContactBook<T> & { items: Contact[] }) {
  return (
    <Rows
      items={items}
      none={t.contacts.none}
      add={t.contacts.add}
      nameOf={(c) => c.name}
      show={(c) => (
        <>
          <p className="break-words">
            <strong>{c.name}</strong>
            {c.job && ` · ${c.job}`}
            {c.part && ` · ${t.contacts.parts[c.part]}`}
          </p>
          <p className="text-muted flex flex-wrap gap-x-4 break-all">
            {c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}
            {c.phone && (
              <a href={`tel:${c.phone_full ? `+${c.phone_full}` : c.phone.replace(/[^\d+]/g, '')}`}>
                {c.phone}
              </a>
            )}
          </p>
        </>
      )}
      form={(c, onClose) => <ContactForm {...book} contact={c} onClose={onClose} />}
      remove={async (c) => book.onSaved(await book.drop(c.id))}
    />
  );
}

function ContactForm<T>({
  parts = false,
  save,
  contact,
  onSaved,
  onClose,
}: ContactBook<T> & { contact: Contact | null; onClose: () => void }) {
  const [draft, setDraft] = useState<ContactDraft>({
    name: contact?.name ?? '',
    job: contact?.job ?? '',
    email: contact?.email ?? '',
    phone: contact?.phone ?? '',
    ...(parts && {
      part: contact?.part ?? '',
      phone_country: phoneCountry(contact?.phone, contact?.phone_full),
    }),
  });
  const form = useSubmit(async () => {
    onSaved(await save(contact?.id ?? null, draft));
    onClose();
  });
  const field = (name: Exclude<keyof typeof draft, 'part' | 'phone_country'>) => ({
    value: draft[name],
    error: form.fields[name],
    onChange: (e: { target: { value: string } }) =>
      setDraft((now) => ({ ...now, [name]: e.target.value })),
  });
  return (
    <Form title={contact ? t.contacts.edit : t.contacts.add} form={form} onClose={onClose}>
      <Field label={t.name} maxLength={120} autoFocus {...field('name')} />
      <Field label={t.optional(t.contacts.job)} maxLength={80} {...field('job')} />
      <Field label={t.optional(t.email)} type="email" maxLength={254} {...field('email')} />
      {parts ? (
        <PhoneField
          label={t.optional(t.phone)}
          value={draft.phone}
          country={draft.phone_country ?? ''}
          error={form.fields.phone}
          onChange={(next) =>
            setDraft((now) => ({ ...now, phone: next.phone, phone_country: next.country }))
          }
        />
      ) : (
        <Field label={t.optional(t.phone)} type="tel" maxLength={20} {...field('phone')} />
      )}
      {parts && (
        <Select
          label={t.contacts.part}
          options={{ '': t.contacts.noPart, ...t.contacts.parts }}
          value={draft.part ?? ''}
          onChange={(e) => setDraft((now) => ({ ...now, part: e.target.value }))}
        />
      )}
    </Form>
  );
}

export function Tasks({ lead, api, onSaved }: Part) {
  const [now] = useState(() => new Date());
  const [problem, setProblem] = useState<string | null>(null);
  const mark = (task: Task) =>
    api.put(lead.id, 'tasks', task.id, { done: !task.done }).then(onSaved, (e: unknown) => {
      setProblem((e as Error).message);
    });
  const show = (task: Task) => {
    const late = !task.done && task.on < dayOf(now);
    return (
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          aria-label={t.agenda.done(task.title)}
          className="accent-brand mt-0.5 size-6 shrink-0"
          checked={task.done}
          onChange={() => void mark(task)}
        />
        <span className="grid min-w-0">
          <span
            className={`break-words ${task.done ? 'text-muted line-through' : 'font-semibold'}`}
          >
            {task.title}
          </span>
          <span className={late ? 'text-bad font-semibold' : 'text-muted'}>
            <span title={plainDay(task.on)}>{shortDay(task.on, now)}</span>
            {task.time && ` ${task.time}`} · {t.tasks[task.kind]}
            {late && ` · ${t.agenda.late}`}
          </span>
          {task.url && !task.done && (
            <a
              href={task.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand-ink justify-self-start font-semibold underline"
            >
              {t.agenda.join}
            </a>
          )}
        </span>
      </label>
    );
  };
  return (
    <>
      {problem && <Notice>{problem}</Notice>}
      <Rows
        items={lead.tasks}
        none={t.todo.none}
        add={t.todo.add}
        nameOf={(task) => task.title}
        show={show}
        form={(task, onClose) => (
          <TaskForm lead={lead} api={api} task={task} onSaved={onSaved} onClose={onClose} />
        )}
        remove={async (task) => onSaved(await api.drop(lead.id, 'tasks', task.id))}
      />
    </>
  );
}

export function TaskForm({
  lead,
  api,
  task,
  meeting,
  onSaved,
  onClose,
}: Part & {
  task: Task | null;
  /** Una demo o una reunión. */ meeting?: string;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState({
    title: task?.title ?? meeting ?? '',
    kind: task?.kind ?? (meeting ? 'MEETING' : 'TASK'),
    on: task?.on ?? '',
    time: task?.time ?? '',
    url: task?.url ?? '',
    invite: meeting !== undefined && lead.email !== null && !lead.no_contact,
  });
  const form = useSubmit(async () => {
    onSaved(await api.put(lead.id, 'tasks', task?.id ?? null, draft));
    onClose();
  });
  const set = (next: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...next }));
  const { TRIAL, ...kinds } = t.tasks;
  const title = task
    ? t.todo.edit
    : meeting === t.todo.demo
      ? t.card.demo
      : meeting
        ? t.card.meeting
        : t.todo.add;
  return (
    <Form title={title} form={form} onClose={onClose}>
      <Field
        label={t.todo.title}
        maxLength={160}
        value={draft.title}
        autoFocus
        onChange={(e) => set({ title: e.target.value })}
        error={form.fields.title}
      />
      {!meeting && draft.kind !== 'TRIAL' && (
        <Select
          label={t.todo.kind}
          options={kinds}
          value={draft.kind}
          onChange={(e) => set({ kind: e.target.value as TaskKind })}
          error={form.fields.kind}
        />
      )}
      {draft.kind === 'TRIAL' && <p>{TRIAL}</p>}
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field
          label={t.todo.on}
          type="date"
          value={draft.on}
          onChange={(e) => set({ on: e.target.value })}
          error={form.fields.on}
        />
        <Field
          label={draft.kind === 'MEETING' ? t.todo.time : t.optional(t.todo.time)}
          type="time"
          value={draft.time}
          onChange={(e) => set({ time: e.target.value })}
          error={form.fields.time}
        />
      </div>
      {draft.kind === 'MEETING' && (
        <>
          <Field
            label={t.todo.url}
            type="url"
            placeholder="https://"
            maxLength={300}
            value={draft.url}
            onChange={(e) => set({ url: e.target.value })}
            error={form.fields.url}
          />
          {lead.email && !lead.no_contact && (
            <Check
              checked={draft.invite}
              onChange={(e) => set({ invite: e.target.checked })}
              error={form.fields.invite}
            >
              {t.todo.invite(lead.email)}
            </Check>
          )}
        </>
      )}
    </Form>
  );
}

/** Lo adjunto en las notas, junto: cada archivo se abre como en su nota. */
export function FileList({ lead }: { lead: OpenLead }) {
  const found = lead.notes.flatMap((note) =>
    [
      ...note.body.matchAll(/!\[[^\]\n]*\]\(imagen:[^)\n]+\)|\[\[(?:archivo|audio):[^\]\n]+\]\]/g),
    ].map(([mark], i) => ({ key: `${note.id}-${String(i)}`, mark, note })),
  );
  if (found.length === 0) return <Empty>{t.files.none}</Empty>;
  return (
    <ul className="grid gap-3">
      {found.map(({ key, mark, note }) => (
        <li
          key={key}
          className="border-line grid grid-cols-[minmax(0,1fr)] gap-1 rounded-xl border p-3"
        >
          <RichText text={mark} />
          <span className="text-muted text-[0.9375rem]">
            {note.author} · {shortDay(note.at.slice(0, 10), new Date(note.at))}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Proposals({ lead, api, onSaved }: Part) {
  const p = t.proposals;
  return (
    <Rows
      items={lead.proposals}
      none={p.none}
      add={p.add}
      nameOf={(x) => x.title}
      show={(x) => (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 break-words">
            <strong>{x.title}</strong>
            {x.amount && <span>{soles(x.amount)}</span>}
            <Tag ok={x.status === 'ACCEPTED'} bad={x.status === 'REJECTED'}>
              {t.statuses[x.status]}
            </Tag>
          </p>
          <p className="text-muted text-[0.9375rem]">
            {p.line(plainDay(x.sent_on), x.valid_until && plainDay(x.valid_until))}
          </p>
          {x.note && <RichText text={x.note} />}
        </div>
      )}
      form={(x, onClose) => (
        <ProposalForm lead={lead} api={api} proposal={x} onSaved={onSaved} onClose={onClose} />
      )}
      remove={async (x) => onSaved(await api.drop(lead.id, 'proposals', x.id))}
    />
  );
}

function ProposalForm({
  lead,
  api,
  proposal,
  onSaved,
  onClose,
}: Part & { proposal: Proposal | null; onClose: () => void }) {
  const p = t.proposals;
  const [draft, setDraft] = useState({
    title: proposal?.title ?? '',
    amount: proposal?.amount ?? lead.amount ?? '',
    sent_on: proposal?.sent_on ?? dayOf(),
    valid_until: proposal?.valid_until ?? '',
    status: proposal?.status ?? ('SENT' as ProposalStatus),
    note: proposal?.note ?? '',
  });
  const form = useSubmit(async () => {
    onSaved(await api.put(lead.id, 'proposals', proposal?.id ?? null, draft));
    onClose();
  });
  const field = (name: keyof typeof draft) => ({
    value: draft[name],
    error: form.fields[name],
    onChange: (e: { target: { value: string } }) =>
      setDraft((now) => ({ ...now, [name]: e.target.value })),
  });
  return (
    <Form title={proposal ? p.edit : p.add} form={form} wide onClose={onClose}>
      <Field label={p.title} maxLength={160} autoFocus {...field('title')} />
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field label={p.amount} inputMode="decimal" maxLength={10} {...field('amount')} />
        <Select label={p.status} options={t.statuses} {...field('status')} />
        <Field label={p.sent} type="date" {...field('sent_on')} />
        <Field label={t.optional(p.until)} type="date" {...field('valid_until')} />
      </div>
      <TextEditor
        label={p.note}
        rows={3}
        maxLength={4000}
        value={draft.note}
        onChange={(note) => setDraft((now) => ({ ...now, note }))}
        error={form.fields.note}
      />
    </Form>
  );
}
