import { useState } from 'react';

import { hour, when } from '../dates';
import { card } from '../participation/common';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type OpenTicket, support, type TeamVisit, teamVisit } from './api';
import { texts } from './texts';

const t = texts.visit;

/** En la consulta de la institución: el pedido de NexoSkill, para aceptarlo, rechazarlo o cortarlo. */
export function VisitAnswer({
  ticket,
  onSent,
}: {
  ticket: OpenTicket;
  onSent: (next: OpenTicket) => void;
}) {
  const answer = (accept: boolean) => async () =>
    onSent(await support.decideVisit(ticket.id, accept));
  const yes = useSubmit(answer(true));
  const no = useSubmit(answer(false));
  const cut = useSubmit(async () => onSent(await support.closeVisit(ticket.id)));
  const visit = ticket.visit;
  if (!visit || (visit.state !== 'WAITING' && visit.state !== 'OPEN')) return null;
  const busy = yes.busy || no.busy || cut.busy;
  const problem = yes.message ?? no.message ?? cut.message;
  const open = visit.state === 'OPEN';
  return (
    <section className={card} aria-label={t.title}>
      <h2 className="text-xl font-bold break-words">
        {open ? t.isOpen(visit.who) : t.wants(visit.who)}
      </h2>
      {problem && <Notice>{problem}</Notice>}
      {!open && (
        <p className="break-words">
          <strong>{t.why}</strong> {visit.reason}
        </p>
      )}
      <p className="text-muted">{open && visit.until ? t.ends(hour(visit.until)) : t.terms}</p>
      <div className="flex flex-wrap gap-3">
        {open ? (
          <Button disabled={busy} onClick={cut.run}>
            {t.cut}
          </Button>
        ) : (
          <>
            <Button disabled={busy} onClick={yes.run}>
              {t.accept}
            </Button>
            <Button look="plain" disabled={busy} onClick={no.run}>
              {t.refuse}
            </Button>
          </>
        )}
      </div>
    </section>
  );
}

/** En el ticket, para el equipo de NexoSkill: cómo va su pedido, y la puerta cuando le dicen que sí. */
export function VisitState({
  id,
  asking,
  onClose,
}: {
  id: string;
  asking: boolean;
  onClose: () => void;
}) {
  const [visit, , setVisit] = useLoad((signal) => teamVisit.show(id, signal), id);
  const [reason, setReason] = useState('');
  const ask = useSubmit(async () => {
    setVisit(await teamVisit.ask(id, reason));
    setReason('');
    onClose();
  });
  const enter = useSubmit(async () => {
    // La pestaña se abre antes de esperar: si no, el navegador la bloquea
    const tab = window.open('', '_blank');
    try {
      const url = await teamVisit.open(id);
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else location.href = url;
    } catch (e) {
      tab?.close();
      setVisit(await teamVisit.show(id));
      throw e;
    }
  });
  const end = useSubmit(async () => setVisit(await teamVisit.close(id)));
  return (
    <>
      {visit && (
        <div
          className="border-line grid gap-3 rounded-xl border p-4"
          role="group"
          aria-label={t.title}
        >
          <p className="break-words">
            <strong>{t.states[visit.state](visit.who)}</strong> {said(visit)}
          </p>
          {(enter.message ?? end.message) && <Notice>{enter.message ?? end.message}</Notice>}
          {(visit.state === 'OPEN' || visit.state === 'WAITING') && (
            <div className="flex flex-wrap gap-3">
              {visit.state === 'OPEN' && visit.mine && (
                <Button disabled={enter.busy} onClick={enter.run}>
                  {t.enter}
                </Button>
              )}
              <Button look="plain" disabled={end.busy} onClick={end.run}>
                {visit.state === 'OPEN' ? t.end : t.withdraw}
              </Button>
            </div>
          )}
        </div>
      )}
      {asking && (
        <Dialog title={t.ask} onClose={onClose}>
          <form onSubmit={ask.onSubmit} className="grid gap-5" noValidate>
            {ask.message && <Notice>{ask.message}</Notice>}
            <p className="text-muted">{t.askAbout}</p>
            <TextArea
              label={t.reason}
              rows={3}
              maxLength={300}
              value={reason}
              error={ask.fields.reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={ask.busy}>
                {t.send}
              </Button>
              <Button look="plain" onClick={onClose}>
                {texts.desk.cancel}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}

const said = ({ state, until, asked_at }: TeamVisit) =>
  state === 'OPEN' && until ? t.ends(hour(until)) : when(asked_at);
