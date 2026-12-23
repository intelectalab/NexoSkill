import { ArrowLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';

import { when } from '../dates';
import { Said } from '../messages/Said';
import { card, Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type DeskApi, type OpenDeskTicket, type Priority, type Status, topics } from './api';
import { Pager, Tabs } from './Tabs';
import { texts } from './texts';

const t = texts.desk;

/** Las consultas por atender: las usa la institución y también el equipo de NexoSkill. */
export function Desk({
  api,
  about,
  ticketId,
}: {
  api: DeskApi;
  about: string;
  ticketId: string | undefined;
}) {
  return ticketId ? (
    <Conversation key={ticketId} api={api} id={ticketId} />
  ) : (
    <All api={api} about={about} />
  );
}

function All({ api, about }: { api: DeskApi; about: string }) {
  const [status, setStatus] = useState<Status>('OPEN');
  const [page, setPage] = useState(1);
  const [shown, error] = useLoad(
    (signal) => api.list(status, page, signal).then((p) => ({ ...p, status })),
    `${status}/${String(page)}`,
  );
  return (
    <section className="grid gap-6">
      <header className="grid gap-2">
        <h1 className="text-4xl font-bold">{t.title}</h1>
        <p className="text-muted text-lg">{about}</p>
      </header>
      <Tabs
        label={t.filter}
        options={t.tabs}
        value={status}
        count={shown?.waiting}
        onChange={(next) => {
          setStatus(next);
          setPage(1);
        }}
      />
      <Loaded value={shown} error={error}>
        {({ data, meta, status: of }) => (
          <>
            {data.length === 0 ? (
              <p className="text-lg">{t.empty[of]}</p>
            ) : (
              <ul className="border-line bg-surface divide-line divide-y overflow-hidden rounded-2xl border">
                {data.map((q) => (
                  <li key={q.id}>
                    <Link
                      to={`/soporte/${q.id}`}
                      className="hover:bg-soft flex min-h-20 items-center gap-4 px-5 py-4 no-underline"
                    >
                      <span className="grid min-w-0 flex-1 gap-1">
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="text-lg font-bold break-words">{q.subject}</span>
                          {q.priority === 'HIGH' && <Tag warn>{t.high}</Tag>}
                        </span>
                        <span className="break-words">{q.who}</span>
                        <span className="text-muted text-[15px]">
                          {topics[q.topic]} · {when(q.at)}
                        </span>
                      </span>
                      <ChevronRight aria-hidden="true" className="text-muted size-5 shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Pager page={page} pages={meta.pages} onChange={setPage} />
          </>
        )}
      </Loaded>
    </section>
  );
}

function Conversation({ api, id }: { api: DeskApi; id: string }) {
  const [ticket, error, setTicket] = useLoad((signal) => api.open(id, signal), id);
  return (
    <section className="grid max-w-3xl gap-6">
      <Link
        to="/soporte"
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {t.back}
      </Link>
      <Loaded value={ticket} error={error}>
        {(open) => <Open key={open.id} api={api} ticket={open} onChange={setTicket} />}
      </Loaded>
    </section>
  );
}

function Open({
  api,
  ticket,
  onChange,
}: {
  api: DeskApi;
  ticket: OpenDeskTicket;
  onChange: (next: OpenDeskTicket) => void;
}) {
  const [body, setBody] = useState('');
  const [wanted, setWanted] = useState<Priority>(ticket.priority);
  const answer = useSubmit(async () => {
    onChange(await api.answer(ticket.id, body));
    setBody('');
  });
  const close = useSubmit(async () => onChange(await api.close(ticket.id)));
  const [problem, setProblem] = useState<string | null>(null);
  const prioritize = (next: Priority) => {
    setWanted(next);
    setProblem(null);
    api.prioritize(ticket.id, next).then(onChange, (e: unknown) => {
      setWanted(ticket.priority);
      setProblem(e instanceof Error ? e.message : null);
    });
  };
  const message = answer.message ?? close.message ?? problem;
  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid min-w-0 flex-1 basis-72 justify-items-start gap-2">
          <h1 className="text-3xl font-bold break-words">{ticket.subject}</h1>
          <p className="text-lg break-words">{ticket.who}</p>
          <p className="flex flex-wrap items-center gap-3">
            <Tag warn={ticket.status === 'OPEN'}>{texts.status[ticket.status]}</Tag>
            <span className="text-muted">{topics[ticket.topic]}</span>
          </p>
        </div>
        <Select
          label={t.priority}
          options={t.priorities}
          value={wanted}
          onChange={(e) => prioritize(e.target.value as Priority)}
        />
      </header>
      <Said messages={ticket.messages} you={texts.you} />
      <form onSubmit={answer.onSubmit} className={card} noValidate>
        {message && <Notice>{message}</Notice>}
        <TextArea
          label={t.answer}
          rows={4}
          maxLength={2000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          error={answer.fields.body}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={answer.busy}>
            {t.send}
          </Button>
          {ticket.status !== 'CLOSED' && (
            <Button look="plain" disabled={close.busy} onClick={close.run}>
              {t.close}
            </Button>
          )}
        </div>
      </form>
    </>
  );
}
