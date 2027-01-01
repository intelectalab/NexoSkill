import { useState } from 'react';

import { day, dayOf, plainDay, when } from '../dates';
import { asApiError } from '../http';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type GuestLink, guestLinks, type OpenGuestLink } from './api';
import { CopyLink } from './CopyLink';
import { texts } from './texts';
import { Cut } from '../ui/Cut';

const t = texts.share;
const inDays = (n: number) => dayOf(new Date(Date.now() + n * 86_400_000));

/** «Compartir», en la cuenta personal de un docente: un enlace y un QR para entrar con un apodo. */
export function Share({ courseId, published }: { courseId: string; published: boolean }) {
  const [round, setRound] = useState(0);
  const [links, error] = useLoad(
    (signal) => guestLinks.of(courseId, signal),
    `${courseId}/${String(round)}`,
  );
  const again = () => setRound((n) => n + 1);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-7">
      <header className="grid max-w-3xl gap-2">
        <h2 className="text-2xl font-bold">{t.title}</h2>
        <p>{t.about}</p>
        <p className="text-muted">{t.official}</p>
      </header>
      {published ? (
        <New courseId={courseId} onMade={again} />
      ) : (
        <p className="bg-soft rounded-2xl p-5">{t.publish}</p>
      )}
      <Loaded value={links} error={error}>
        {(all) => {
          const closed = all.filter((l) => !l.open);
          return (
            <>
              {all
                .filter((l) => l.open)
                .map((l) => (
                  <Open key={l.id} id={l.id} onClosed={again} />
                ))}
              {closed.length > 0 && (
                <section className="grid gap-2">
                  <h3 className="text-xl font-bold">{t.before}</h3>
                  <Cut shown={all.length} total={all.total} last />
                  <ul className="sheet divide-line divide-y">
                    {closed.map((l) => (
                      <Closed key={l.id} link={l} />
                    ))}
                  </ul>
                </section>
              )}
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

function New({ courseId, onMade }: { courseId: string; onMade: () => void }) {
  const [max, setMax] = useState('40');
  const [closes, setCloses] = useState(() => inDays(30));
  const form = useSubmit(async () => {
    await guestLinks.open({ course_id: courseId, max_guests: max, closes_on: closes });
    onMade();
  });
  const problem = form.message ?? form.fields.course_id;
  return (
    <form onSubmit={form.onSubmit} noValidate className="grid max-w-3xl gap-4">
      {problem && <Notice>{problem}</Notice>}
      <div className="grid items-start gap-4 sm:grid-cols-[1fr_1fr_auto]">
        <Field
          label={t.max}
          type="number"
          min={1}
          max={500}
          value={max}
          error={form.fields.max_guests}
          onChange={(e) => setMax(e.target.value)}
        />
        <Field
          label={t.closes}
          hint={t.closesHint}
          type="date"
          min={inDays(0)}
          max={inDays(119)}
          value={closes}
          error={form.fields.closes_on}
          onChange={(e) => setCloses(e.target.value)}
        />
        <Button type="submit" disabled={form.busy} className="justify-self-start sm:mt-7">
          {t.make}
        </Button>
      </div>
    </form>
  );
}

function Open({ id, onClosed }: { id: string; onClosed: () => void }) {
  const [link, error] = useLoad((signal) => guestLinks.show(id, signal), id);
  const [closing, setClosing] = useState(false);
  const [code, setCode] = useState<{ name: string; code: string; hours: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const forWho = async (person: OpenGuestLink['people'][number]) => {
    setProblem(null);
    try {
      setCode({ name: person.nickname, ...(await guestLinks.code(id, person.id)) });
    } catch (e) {
      setProblem(asApiError(e).message);
    }
  };
  return (
    <section
      aria-label={t.open}
      className="border-line bg-surface grid grid-cols-[minmax(0,1fr)] gap-6 rounded-2xl border p-5 sm:p-7"
    >
      <Loaded value={link} error={error}>
        {(l) => (
          <>
            <div className="grid gap-6 md:grid-cols-[13rem_minmax(0,1fr)]">
              {l.qr && (
                <img
                  src={`data:image/svg+xml;utf8,${encodeURIComponent(l.qr)}`}
                  alt={t.qr}
                  className="bg-label w-52 max-w-full rounded-xl p-2"
                />
              )}
              <div className="grid min-w-0 content-start gap-4">
                <div>
                  <h3 className="text-xl font-bold">{t.entered(l.guests, l.max_guests)}</h3>
                  <p className="text-muted">{t.until(when(l.closes_at))}</p>
                </div>
                {l.url && <CopyLink url={l.url} />}
                <Button
                  look="plain"
                  className="justify-self-start"
                  onClick={() => setClosing(true)}
                >
                  {t.close}
                </Button>
              </div>
            </div>
            <div className="grid gap-2">
              <h4 className="text-lg font-bold">{t.who}</h4>
              {problem && <Notice>{problem}</Notice>}
              {l.people.length === 0 ? (
                <p className="text-muted">{t.nobody}</p>
              ) : (
                <ul className="divide-line divide-y">
                  {l.people.map((p) => (
                    <li
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
                    >
                      <span className="grid min-w-0">
                        <strong className="break-words">{p.nickname}</strong>
                        {p.last_seen_at && (
                          <span className="text-muted text-[0.9375rem]">
                            {t.seen(when(p.last_seen_at))}
                          </span>
                        )}
                      </span>
                      <Button look="plain" onClick={() => void forWho(p)}>
                        {t.code}
                        <span className="sr-only">: {p.nickname}</span>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {closing && (
              <Confirm
                title={t.closeTitle}
                detail={t.closeDetail}
                action={t.close}
                onConfirm={() => guestLinks.close(id).then(onClosed)}
                onClose={() => setClosing(false)}
              />
            )}
          </>
        )}
      </Loaded>
      {code && (
        <Dialog title={t.codeFor(code.name)} onClose={() => setCode(null)}>
          <div className="grid gap-5">
            <p className="bg-soft rounded-xl p-4 text-center text-3xl font-bold tracking-widest break-all">
              {code.code}
            </p>
            <p>{t.codeAbout(code.hours)}</p>
            <Button className="justify-self-start" onClick={() => setCode(null)}>
              {t.done}
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

const Closed = ({ link: l }: { link: GuestLink }) => (
  <li className="grid gap-0.5 py-3">
    <strong>{t.closedOn(day(l.closes_at))}</strong>
    <span className="tabular-nums">
      {l.summary
        ? t.summary(l.summary.people, l.summary.answers, l.summary.percent)
        : t.entered(l.guests, l.max_guests)}
    </span>
    <span className="text-muted">
      {l.forgotten ? t.forgotten : t.keeps(plainDay(l.forgets_on))}
    </span>
  </li>
);
