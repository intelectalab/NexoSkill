import { useState } from 'react';

import { PageTitle } from '../ui/PageTitle';
import { plainDay } from '../dates';
import { asApiError } from '../http';
import { soles } from '../leads/look';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { Figures } from './Clients';
import { HealthTag, renewsSoon } from './ClientList';
import { ClientMail } from './ClientMail';
import { type ClientCard, clientsApi, type KeptClient } from './clientsApi';
import { clientsTexts, daysTo } from './clientsTexts';

const t = clientsTexts.renewals;

/** Quién renueva o termina su prueba, en qué orden y por cuánto. */
export function Renewals() {
  const [data, error] = useLoad(clientsApi.all, 'clients');
  const [writing, setWriting] = useState<ClientCard | null>(null);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const warn = (c: KeptClient) => {
    setSent(false);
    setProblem(null);
    clientsApi
      .open(c.id)(new AbortController().signal)
      .then(setWriting, (e: unknown) => setProblem(asApiError(e).message));
  };
  const list = (title: string, clients: KeptClient[]) => (
    <section className="border-line bg-surface rounded-2xl border p-5">
      <h2 className="text-2xl font-bold">{title}</h2>
      {clients.length === 0 && <p className="mt-2">{t.none}</p>}
      <ul className="divide-line divide-y">
        {clients.map((c) => {
          const plan = c.plan;
          if (!plan?.ends_on) return null;
          return (
            <li
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3"
            >
              <span className="grid min-w-0 flex-[1_1_16rem]">
                <span className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/clientes/${c.id}`}
                    className="text-brand-ink text-lg font-semibold break-words underline"
                  >
                    {c.name}
                  </Link>
                  <HealthTag health={c.health} />
                </span>
                <span className="text-muted">
                  {plan.trial ? t.trial : t.kinds[plan.period]}: {plainDay(plan.ends_on)},{' '}
                  {t.when(plan.ends_on)}
                </span>
              </span>
              <span className="flex items-center gap-4">
                {!plan.trial && (
                  <strong className="tabular-nums">{soles(String(plan.price))}</strong>
                )}
                <Button look="plain" aria-label={t.warnOf(c.name)} onClick={() => warn(c)}>
                  {t.warn}
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
  return (
    <section className="grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
      <header className="grid gap-1">
        <PageTitle>{t.title}</PageTitle>
        <p className="text-muted text-lg">{t.about}</p>
      </header>
      {problem && <Notice>{problem}</Notice>}
      {sent && (
        <p role="status" className="bg-ok-soft rounded-xl p-4">
          {clientsTexts.mail.sent}
        </p>
      )}
      <Loaded value={data} error={error}>
        {(all) => {
          const dated = all
            .filter((c) => !c.suspended && c.plan?.ends_on)
            .sort((a, b) => (a.plan?.ends_on ?? '').localeCompare(b.plan?.ends_on ?? ''));
          const soon = dated.filter(renewsSoon);
          const late = dated.filter((c) => daysTo(c.plan?.ends_on ?? '') < 0);
          const later = dated.filter((c) => !soon.includes(c) && !late.includes(c));
          const paying = soon.filter((c) => !c.plan?.trial);
          return (
            <>
              <Figures
                list={[
                  [String(soon.length), t.in30],
                  [
                    soles(paying.reduce((n, c) => n + (c.plan?.price ?? 0), 0).toFixed(2)),
                    t.amount,
                  ],
                  [String(soon.filter((c) => c.health === 'RISK').length), t.risk],
                  [String(soon.length - paying.length), t.trials],
                ]}
              />
              {late.length > 0 && list(t.late, late)}
              {list(t.soon, soon)}
              {later.length > 0 && list(t.later, later)}
            </>
          );
        }}
      </Loaded>
      {writing && (
        <ClientMail
          client={writing}
          template={writing.reasons.includes('LATE') ? 'late' : 'renew'}
          onSent={() => {
            setWriting(null);
            setSent(true);
          }}
          onClose={() => setWriting(null)}
        />
      )}
    </section>
  );
}
