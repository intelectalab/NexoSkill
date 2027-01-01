import { Empty } from '../ui/Empty';
import { ArrowLeft, BookText, ChevronRight, PenLine, Star } from 'lucide-react';
import { PageTitle } from '../ui/PageTitle';
import { useState } from 'react';

import { when } from '../dates';
import type { Role } from '../institution/api';
import { Said } from '../messages/Said';
import { card, Tag } from '../participation/common';
import { cameFrom } from '../router';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type OpenTicket, support, topics } from './api';
import { Ask, holds } from './Ask';
import { NewsList } from './news';
import { BOOK_PATH, texts } from './texts';
import { VisitAnswer } from './VisitAsk';
import { Cut } from '../ui/Cut';

const t = texts.help;
const LETTERS = 5000;

/** Lo que más se pregunta, y mis consultas a quien puede resolverlas. */
export function Help({ role, ticketId }: { role: Role; ticketId: string | undefined }) {
  return ticketId ? <Mine key={ticketId} id={ticketId} /> : <All role={role} />;
}

function All({ role }: { role: Role }) {
  const [list, error] = useLoad((signal) => support.list(signal), 'mine');
  const [asking, setAsking] = useState(false);
  const [help, helpError] = useLoad(support.help, 'help');
  const [text, setText] = useState('');
  const found = (help ?? []).filter((h) => holds(`${h.title} ${h.body}`, text));
  return (
    <section className="grid gap-8">
      <header className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageTitle>{t.title}</PageTitle>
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
              <Cut shown={all.length} total={all.total} last />
              <ul className="sheet divide-line divide-y">
                {all.map((q) => (
                  <li key={q.id}>
                    <Link
                      to={`/ayuda/${q.id}`}
                      className="hover:bg-soft flex min-h-16 items-center gap-4 px-2 py-3 no-underline"
                    >
                      <span className="grid min-w-0 flex-1 gap-1">
                        <span className="text-lg font-bold break-words">{q.subject}</span>
                        <span className="text-muted flex flex-wrap items-center gap-x-3 gap-y-1">
                          <Tag ok={q.status === 'SOLVED'} warn={q.unread}>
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
      {(role === 'COORDINATOR' || role === 'TEACHER') && <NewsList />}
      <section className="grid gap-3">
        <h2 className="text-2xl font-bold">{t.questions}</h2>
        {help && help.length > 5 && (
          <Field
            label={t.search}
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        )}
        {helpError && <Notice>{helpError}</Notice>}
        {help && found.length === 0 && <Empty>{t.nothing}</Empty>}
        <div className="sheet divide-line divide-y">
          {found.map(({ id, title: question, body: answer }) => (
            <details key={id} className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-2 py-3 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                <span className="flex-1">{question}</span>
                <ChevronRight
                  aria-hidden="true"
                  className="text-muted size-5 shrink-0 group-open:rotate-90"
                />
              </summary>
              <p className="max-w-[65ch] px-5 pb-5 break-words whitespace-pre-line">{answer}</p>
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
      {asking && (
        <Ask
          administrator={role === 'COORDINATOR'}
          from={cameFrom() ?? '/ayuda'}
          onClose={() => setAsking(false)}
        />
      )}
    </section>
  );
}

function Mine({ id }: { id: string }) {
  const [ticket, error, setTicket] = useLoad((signal) => support.open(id, signal), id);
  return (
    <section className="grid gap-6">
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
                <Tag ok={open.status === 'SOLVED'}>{texts.status[open.status]}</Tag>
                <span className="text-muted">
                  {[open.code, open.area ?? topics[open.topic], open.course]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </p>
            </header>
            {open.answer_hours !== null && (
              <p className="bg-soft rounded-xl p-4">{t.expect(open.answer_hours)}</p>
            )}
            <Said messages={open.messages} you={texts.you} />
            <VisitAnswer ticket={open} onSent={setTicket} />
            {(open.status === 'SOLVED' || open.status === 'CLOSED') && (
              <Rate ticket={open} onSent={setTicket} />
            )}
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
  const done = ticket.status === 'SOLVED';
  if (!ticket.can_write) return <p className="text-muted text-lg">{t.closed}</p>;
  return (
    <form onSubmit={form.onSubmit} className={card} noValidate>
      {(form.message ?? solve.message) && <Notice>{form.message ?? solve.message}</Notice>}
      <TextEditor
        label={t.more}
        hint={done ? t.reopen : t.bodyHint}
        rows={3}
        maxLength={LETTERS}
        value={body}
        onChange={(text) => setBody(text)}
        error={form.fields.body}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={form.busy}>
          {t.send}
        </Button>
        {!done && (
          <Button look="plain" disabled={solve.busy} onClick={solve.run}>
            {t.solved}
          </Button>
        )}
      </div>
    </form>
  );
}

function Rate({ ticket, onSent }: { ticket: OpenTicket; onSent: (next: OpenTicket) => void }) {
  const [stars, setStars] = useState(0);
  const [note, setNote] = useState('');
  const form = useSubmit(async () => onSent(await support.rate(ticket.id, stars, note)));
  if (ticket.rating !== null)
    return (
      <p className="bg-ok-soft rounded-xl p-4" role="status">
        <strong>
          {t.rated}: {t.stars(ticket.rating)}.
        </strong>{' '}
        {t.thanks}
      </p>
    );
  return (
    <form onSubmit={form.onSubmit} className={card} noValidate>
      {(form.message ?? form.fields.rating) && (
        <Notice>{form.message ?? form.fields.rating}</Notice>
      )}
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-lg font-bold">{t.rate}</legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label
              key={n}
              className="has-focus-visible:outline-brand grid size-12 cursor-pointer place-items-center rounded-full has-focus-visible:outline-3"
            >
              <input
                type="radio"
                name="rating"
                value={n}
                checked={stars === n}
                onChange={() => setStars(n)}
                className="sr-only"
              />
              <span className="sr-only">{t.stars(n)}</span>
              <Star
                aria-hidden="true"
                className={`size-8 ${n <= stars ? 'fill-mark text-ink' : 'text-muted'}`}
              />
            </label>
          ))}
        </div>
      </fieldset>
      {stars > 0 && (
        <>
          <TextArea
            label={t.rateNote}
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            error={form.fields.rating_note}
          />
          <Button type="submit" className="justify-self-start" disabled={form.busy}>
            {t.rateSend}
          </Button>
        </>
      )}
    </form>
  );
}
