import { ArrowLeft, BookText, ChevronRight, PenLine } from 'lucide-react';
import { useState } from 'react';

import { when } from '../dates';
import type { Role } from '../institution/api';
import { Said } from '../messages/Said';
import { card, Tag } from '../participation/common';
import { navigate } from '../router';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type OpenTicket, support, type Topic, topics } from './api';
import { BOOK_PATH, questions, texts } from './texts';

const t = texts.help;
const LETTERS = 2000;

/** Lo que más se pregunta, y mis consultas a quien puede resolverlas. */
export function Help({ role, ticketId }: { role: Role; ticketId: string | undefined }) {
  return ticketId ? <Mine key={ticketId} id={ticketId} /> : <All role={role} />;
}

function All({ role }: { role: Role }) {
  const [list, error] = useLoad((signal) => support.list(signal), 'mine');
  const [asking, setAsking] = useState(false);
  return (
    <section className="grid max-w-3xl gap-8">
      <header className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-4xl font-bold">{t.title}</h1>
          <Button onClick={() => setAsking(true)}>
            <PenLine aria-hidden="true" className="-ml-1 inline size-5" /> {t.ask}
          </Button>
        </div>
        <p className="text-muted text-lg">
          {role === 'COORDINATOR' ? t.to.COORDINATOR : t.to.other}
        </p>
      </header>
      <Loaded value={list} error={error}>
        {(all) =>
          all.length > 0 && (
            <section className="grid gap-3">
              <h2 className="text-2xl font-bold">{t.mine}</h2>
              <ul className="border-line bg-surface divide-line divide-y overflow-hidden rounded-2xl border">
                {all.map((q) => (
                  <li key={q.id}>
                    <Link
                      to={`/ayuda/${q.id}`}
                      className="hover:bg-soft flex min-h-16 items-center gap-4 px-5 py-3 no-underline"
                    >
                      <span className="grid min-w-0 flex-1 gap-1">
                        <span className="text-lg font-bold break-words">{q.subject}</span>
                        <span className="text-muted flex flex-wrap items-center gap-x-3 gap-y-1">
                          <Tag warn={q.unread}>
                            {q.unread ? texts.newAnswer : texts.status[q.status]}
                          </Tag>
                          {when(q.at)}
                        </span>
                      </span>
                      <ChevronRight aria-hidden="true" className="text-muted size-5 shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )
        }
      </Loaded>
      <section className="grid gap-3">
        <h2 className="text-2xl font-bold">{t.questions}</h2>
        <div className="border-line bg-surface divide-line divide-y rounded-2xl border">
          {questions[role].map(([question, answer]) => (
            <details key={question} className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 py-3 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                <span className="flex-1">{question}</span>
                <ChevronRight
                  aria-hidden="true"
                  className="text-muted size-5 shrink-0 group-open:rotate-90"
                />
              </summary>
              <p className="max-w-[65ch] px-5 pb-5">{answer}</p>
            </details>
          ))}
        </div>
      </section>
      <Link
        to={BOOK_PATH}
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold underline"
      >
        <BookText aria-hidden="true" className="size-5" /> {t.book}
      </Link>
      {asking && <Ask onClose={() => setAsking(false)} />}
    </section>
  );
}

function Ask({ onClose }: { onClose: () => void }) {
  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState<Topic>('COURSES');
  const [body, setBody] = useState('');
  const form = useSubmit(async () => {
    navigate(`/ayuda/${(await support.ask({ subject, topic, body })).id}`);
  });
  return (
    <Dialog title={t.ask} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.subject}
          maxLength={120}
          value={subject}
          autoFocus
          onChange={(e) => setSubject(e.target.value)}
          error={form.fields.subject}
        />
        <Select
          label={t.topic}
          options={topics}
          value={topic}
          onChange={(e) => setTopic(e.target.value as Topic)}
          error={form.fields.topic}
        />
        <TextArea
          label={t.body}
          hint={t.bodyHint}
          rows={5}
          maxLength={LETTERS}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          error={form.fields.body}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.send}
          </Button>
          <Button look="plain" onClick={onClose}>
            {t.cancel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function Mine({ id }: { id: string }) {
  const [ticket, error, setTicket] = useLoad((signal) => support.open(id, signal), id);
  return (
    <section className="grid max-w-3xl gap-6">
      <Link
        to="/ayuda"
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {t.back}
      </Link>
      <Loaded value={ticket} error={error}>
        {(open) => (
          <>
            <header className="grid justify-items-start gap-2">
              <h1 className="text-3xl font-bold break-words">{open.subject}</h1>
              <p className="flex flex-wrap items-center gap-3">
                <Tag>{texts.status[open.status]}</Tag>
                <span className="text-muted">{topics[open.topic]}</span>
              </p>
            </header>
            <Said messages={open.messages} you={texts.you} />
            <More ticket={open} onSent={setTicket} />
          </>
        )}
      </Loaded>
    </section>
  );
}

function More({ ticket, onSent }: { ticket: OpenTicket; onSent: (next: OpenTicket) => void }) {
  const [body, setBody] = useState('');
  const form = useSubmit(async () => {
    onSent(await support.add(ticket.id, body));
    setBody('');
  });
  const solve = useSubmit(async () => onSent(await support.solved(ticket.id)));
  const closed = ticket.status === 'CLOSED';
  return (
    <form onSubmit={form.onSubmit} className={card} noValidate>
      {(form.message ?? solve.message) && <Notice>{form.message ?? solve.message}</Notice>}
      <TextArea
        label={t.more}
        hint={closed ? t.reopen : undefined}
        rows={3}
        maxLength={LETTERS}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        error={form.fields.body}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={form.busy}>
          {t.send}
        </Button>
        {!closed && (
          <Button look="plain" disabled={solve.busy} onClick={solve.run}>
            {t.solved}
          </Button>
        )}
      </div>
    </form>
  );
}
