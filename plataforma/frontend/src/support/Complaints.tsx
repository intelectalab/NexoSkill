import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { PageTitle } from '../ui/PageTitle';
import { plainDay, when } from '../dates';
import { card, Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import type { BookApi, Complaint } from './api';
import { Sheet } from './Sheet';
import { Pager, Tabs } from './Tabs';
import { texts } from './texts';

const t = texts.complaints;
type Tab = 'pending' | 'answered';

/** Lo que llegó al libro: el de la institución o el de NexoSkill. */
export function Complaints({ api, about, link }: { api: BookApi; about: string; link: string }) {
  const [tab, setTab] = useState<Tab>('pending');
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [shown, error] = useLoad(
    (signal) => api.list(tab === 'answered', page, signal).then((p) => ({ ...p, tab })),
    `${tab}/${String(page)}/${String(version)}`,
  );
  const [answering, setAnswering] = useState<Complaint | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const late = (c: Complaint) => new Date(`${c.due_on}T23:59:59`) < new Date();
  return (
    <section className="grid gap-6">
      <header className="grid gap-2">
        <PageTitle>{t.title}</PageTitle>
        <p className="text-muted text-lg">{about}</p>
        <p className="break-words">
          {t.address}{' '}
          <a href={link} className="text-brand-ink font-semibold break-all underline">
            {link.replace(/^https?:\/\//, '')}
          </a>
          .
        </p>
      </header>
      <Tabs
        label={t.filter}
        options={{ pending: t.pending, answered: t.answered }}
        value={tab}
        count={shown?.waiting}
        onChange={(next) => {
          setTab(next);
          setPage(1);
          setNotice(null);
        }}
      />
      <p role="status" className={notice ? 'text-ok font-semibold' : 'sr-only'}>
        {notice}
      </p>
      <Loaded value={shown} error={error}>
        {({ data, meta, tab: of }) => (
          <>
            {data.length === 0 && <Empty>{t.empty[of]}</Empty>}
            <ul className="grid gap-4">
              {data.map((c) => (
                <li key={c.id} className={card}>
                  <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <h2 className="text-2xl font-bold tabular-nums">{c.code}</h2>
                    <Tag>{texts.book.kinds[c.kind]}</Tag>
                    {c.answer === null && (
                      <Tag bad={late(c)}>{(late(c) ? t.late : t.due)(plainDay(c.due_on))}</Tag>
                    )}
                  </header>
                  <Sheet complaint={c} />
                  {c.answer === null ? (
                    <Button className="justify-self-start" onClick={() => setAnswering(c)}>
                      {t.respond} <span className="sr-only">{c.code}</span>
                    </Button>
                  ) : (
                    <div className="bg-soft grid gap-1 rounded-xl px-4 py-3">
                      <h3 className="font-semibold">{t.answer}</h3>
                      <p className="break-words whitespace-pre-wrap">{c.answer}</p>
                      <p className="text-muted">{c.answered_at && when(c.answered_at)}</p>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <Pager page={page} pages={meta.pages} onChange={setPage} />
          </>
        )}
      </Loaded>
      <p className="text-muted max-w-[65ch]">{t.legal}</p>
      {answering && (
        <Answer
          api={api}
          complaint={answering}
          onClose={() => setAnswering(null)}
          onSent={() => {
            setAnswering(null);
            setNotice(t.sent);
            setPage(1);
            setVersion((n) => n + 1);
          }}
        />
      )}
    </section>
  );
}

function Answer({
  api,
  complaint,
  onClose,
  onSent,
}: {
  api: BookApi;
  complaint: Complaint;
  onClose: () => void;
  onSent: () => void;
}) {
  const [answer, setAnswer] = useState('');
  const form = useSubmit(async () => {
    await api.answer(complaint.id, answer);
    onSent();
  });
  return (
    <Dialog title={t.respondTo(complaint.code)} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <p>
          <b>{t.asks}:</b> {complaint.request}
        </p>
        <TextArea
          label={t.answer}
          hint={t.answerHint}
          rows={7}
          maxLength={3000}
          value={answer}
          autoFocus
          onChange={(e) => setAnswer(e.target.value)}
          error={form.fields.answer}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.send}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
