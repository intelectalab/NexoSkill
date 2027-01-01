import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { ArrowLeft, ChevronRight, PenLine } from 'lucide-react';
import { MenuTitle } from '../ui/PageTitle';
import { useDeferredValue, useState } from 'react';

import { when } from '../dates';
import type { Role } from '../institution/api';
import { card, Tag } from '../participation/common';
import { useMay } from '../permissions';
import { navigate } from '../router';
import { Pager } from '../support/Tabs';
import { Button } from '../ui/Button';
import { Cut } from '../ui/Cut';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { texts as listTexts } from '../ui/listTexts';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Contact, messages, type OpenThread, type Thread } from './api';
import { Said } from './Said';
import { texts as t } from './texts';

const MAX = 5000;
const nameOf = (thread: Thread) => thread.with ?? t.office;

/** Las conversaciones entre las familias y la institución. */
export function Messages({ role, threadId }: { role: Role; threadId: string | undefined }) {
  return threadId ? <Conversation key={threadId} id={threadId} role={role} /> : <All role={role} />;
}

function All({ role }: { role: Role }) {
  const writes = useMay('messages.send');
  const [page, setPage] = useState(1);
  const [list, error] = useLoad((signal) => messages.page(page, signal), String(page));
  const [writing, setWriting] = useState(false);
  const add = writes && (
    <Button onClick={() => setWriting(true)}>
      <PenLine aria-hidden="true" className="-ml-1 inline size-5" /> {t.create}
    </Button>
  );
  return (
    <section className="grid gap-6">
      <header className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <MenuTitle>{t.title}</MenuTitle>
          {add}
        </div>
        <p className="text-muted text-lg">{t.about[role]}</p>
      </header>
      <Loaded value={list} error={error}>
        {({ data: all, total = all.length }) =>
          all.length === 0 ? (
            <Empty action={add}>{t.empty}</Empty>
          ) : (
            <>
              <p role="status" className="text-muted">
                {listTexts.count(total, t.one, t.many)}
              </p>
              <ul className="sheet divide-line divide-y">
                {all.map((m) => (
                  <li key={m.id}>
                    <Link
                      to={`/mensajes/${m.id}`}
                      className="hover:bg-soft flex min-h-20 items-center gap-4 px-2 py-4 no-underline"
                    >
                      <span className="grid min-w-0 flex-1 gap-0.5">
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="text-lg font-bold break-words">{nameOf(m)}</span>
                          {m.unread > 0 && <Tag warn>{t.unread(m.unread)}</Tag>}
                        </span>
                        <span className="text-muted text-[0.9375rem] break-words">
                          {role === 'PARENT' ? t.aboutStudent(m.student) : t.familyOf(m.student)}
                        </span>
                        <span className={`truncate ${m.unread > 0 ? 'font-semibold' : ''}`}>
                          {m.last_mine && `${t.you}: `}
                          {m.last}
                        </span>
                        <span className="text-muted text-[0.9375rem]">{when(m.at)}</span>
                      </span>
                      <ChevronRight aria-hidden="true" className="text-muted size-5 shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
              <Pager page={page} pages={Math.ceil(total / 25)} onChange={setPage} />
            </>
          )
        }
      </Loaded>
      {writing && <Write role={role} onClose={() => setWriting(false)} />}
    </section>
  );
}

function Conversation({ id, role }: { id: string; role: Role }) {
  const writes = useMay('messages.send');
  const [times, setTimes] = useState(1);
  const [thread, error, setThread] = useLoad(
    (signal) => messages.open(id, times, signal),
    `${id}/${String(times)}`,
  );
  return (
    <section className="grid gap-6">
      <Link
        to="/mensajes"
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {t.back}
      </Link>
      <Loaded value={thread} error={error}>
        {(open) => (
          <>
            <header className="grid gap-1">
              <h1 className="text-3xl font-bold break-words">{nameOf(open)}</h1>
              <p className="text-muted text-lg break-words">
                {role === 'PARENT' ? t.aboutStudent(open.student) : t.familyOf(open.student)}
              </p>
            </header>
            {(open.total ?? 0) > open.messages.length && (
              <div className="grid justify-items-start gap-2">
                <Cut shown={open.messages.length} total={open.total} last />
                <Button look="plain" onClick={() => setTimes(times + 1)}>
                  {t.before}
                </Button>
              </div>
            )}
            <Said messages={open.messages} you={t.you} />
            {open.can_write && writes ? (
              <Reply id={id} onSent={setThread} />
            ) : (
              <p className="bg-soft rounded-xl px-4 py-3">
                {open.can_write ? t.notAllowed : t.closed}
              </p>
            )}
          </>
        )}
      </Loaded>
    </section>
  );
}

function Reply({ id, onSent }: { id: string; onSent: (next: OpenThread) => void }) {
  const [body, setBody] = useState('');
  const form = useSubmit(async () => {
    onSent(await messages.reply(id, body));
    setBody('');
  });
  return (
    <form onSubmit={form.onSubmit} className={card} noValidate>
      {form.message && <Notice>{form.message}</Notice>}
      <TextEditor
        label={t.message}
        hint={t.privacy}
        rows={3}
        maxLength={MAX}
        value={body}
        onChange={(text) => setBody(text)}
        error={form.fields.body}
      />
      <Button type="submit" className="justify-self-start" disabled={form.busy}>
        {t.send}
      </Button>
    </form>
  );
}

function Write({ role, onClose }: { role: Role; onClose: () => void }) {
  const family = role === 'PARENT';
  const [q, setQ] = useState('');
  const asked = useDeferredValue(q.trim());
  const [found, error] = useLoad((signal) => messages.contacts(asked, signal), asked);
  const [to, setTo] = useState<Contact | null>(null);
  const [body, setBody] = useState('');
  const form = useSubmit(async () => {
    if (to) navigate(`/mensajes/${(await messages.start(to, body)).id}`);
  });
  const who = (c: Contact) => (c.person_id === null ? t.office : c.person);
  const about = (c: Contact) =>
    family
      ? `${t.aboutStudent(c.student)} · ${c.person_id === null ? t.officeDetail : c.detail}`
      : t.familyOf(c.student);
  return (
    <Dialog title={t.create} onClose={onClose}>
      {to === null ? (
        <div className="grid gap-4">
          {family ? (
            <p className="font-semibold">{t.to.PARENT}</p>
          ) : (
            <Field
              label={t.to.other}
              type="search"
              value={q}
              maxLength={80}
              onChange={(e) => setQ(e.target.value)}
            />
          )}
          <Loaded value={found} error={error}>
            {(all) =>
              all.length === 0 ? (
                <p>{family ? t.noContacts.PARENT : t.noContacts.other}</p>
              ) : (
                <>
                  <ul className="border-line divide-line divide-y rounded-2xl border">
                    {all.map((c) => (
                      <li key={`${c.student_id}/${c.person_id ?? ''}`}>
                        <button
                          type="button"
                          onClick={() => setTo(c)}
                          className="hover:bg-soft grid min-h-14 w-full gap-0.5 px-4 py-3 text-left"
                        >
                          <span className="font-semibold break-words">{who(c)}</span>
                          <span className="text-muted text-[0.9375rem] break-words">
                            {about(c)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {all.length >= 30 && <p className="text-muted">{t.more}</p>}
                </>
              )
            }
          </Loaded>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      ) : (
        <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
          {form.message && <Notice>{form.message}</Notice>}
          <div className="bg-soft flex flex-wrap items-center gap-3 rounded-xl px-4 py-3">
            <div className="min-w-0 flex-1 basis-40">
              <p className="font-semibold break-words">{who(to)}</p>
              <p className="text-muted text-[0.9375rem] break-words">{about(to)}</p>
            </div>
            <Button look="plain" onClick={() => setTo(null)}>
              {t.change}
            </Button>
          </div>
          <TextEditor
            label={t.message}
            hint={t.privacy}
            rows={5}
            maxLength={MAX}
            value={body}
            autoFocus
            onChange={(text) => setBody(text)}
            error={form.fields.body}
          />
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={form.busy}>
              {t.send}
            </Button>
            <Cancel onClose={onClose}>{t.cancel}</Cancel>
          </div>
        </form>
      )}
    </Dialog>
  );
}
