import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { isNear, Usage } from '../billing/Usage';
import { day, soon } from '../dates';
import { asApiError } from '../http';
import type { NoteKind } from '../leads/api';
import { Form } from '../leads/Form';
import { Contacts } from '../leads/Parts';
import { texts as leads } from '../leads/texts';
import { Tag } from '../participation/common';
import { texts as support } from '../support/texts';
import { Tabs } from '../support/Tabs';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Admin, api, shortUrl } from './api';
import { HealthTag, why } from './ClientList';
import { ClientMail } from './ClientMail';
import { type ClientCard, clientsApi } from './clientsApi';
import { ClientTasks } from './ClientTasks';
import {
  clientsTexts,
  daysSince,
  daysTo,
  enrolled,
  type Template,
  percentIn,
} from './clientsTexts';
import { OneClient } from './OneClient';

const t = clientsTexts.card;
type Tab = keyof typeof t.tabs;
const box = 'border-line bg-surface grid content-start gap-4 rounded-2xl border p-5';

interface Part {
  client: ClientCard;
  onSaved: (next: ClientCard) => void;
}

/** Lo que conviene hacer con él, y con qué texto escribirle. */
function advices(c: ClientCard): [text: string, template: Template][] {
  const a = t.advices;
  const left = c.plan?.ends_on ? daysTo(c.plan.ends_on) : null;
  const all: [boolean, string, Template][] = [
    [c.reasons.includes('LATE'), a.late, 'late'],
    [c.reasons.includes('LOW_USE'), a.use, 'use'],
    [!c.suspended && isNear(c.students), a.upgrade, 'upgrade'],
    [
      !c.suspended && left !== null && left >= 0 && left < 15,
      c.plan?.trial ? a.trial : a.renew,
      'renew',
    ],
    [!c.suspended && daysSince(c.created_at) < 10, a.welcome, 'welcome'],
  ];
  return all.flatMap(([on, text, template]) => (on ? [[text, template]] : []));
}

/** Todo lo de un cliente: cómo está, qué se habló con él y qué sigue. */
export function ClientPage({ id, admin }: { id: string; admin: Admin }) {
  const [data, error, setData] = useLoad(clientsApi.open(id), id);
  const [tab, setTab] = useState<Tab>('summary');
  const [mail, setMail] = useState<Template | null>(null);
  const [sent, setSent] = useState(false);
  const sees = (['institutions.view', 'billing', 'plans'] as const).some((p) =>
    admin.permissions.includes(p),
  );
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <Link to="/clientes" className="text-brand-ink justify-self-start font-semibold underline">
        {t.back}
      </Link>
      <Loaded value={data} error={error}>
        {(client) => {
          const { plan, support: tickets, ...rest } = t.tabs;
          const part = { client, onSaved: setData };
          return (
            <>
              <header className="flex flex-wrap items-end justify-between gap-4">
                <div className="grid min-w-0 gap-1">
                  <h1 className="flex flex-wrap items-center gap-3 text-4xl font-bold break-words">
                    {client.name} <HealthTag health={client.health} />
                  </h1>
                  <a
                    href={client.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-muted justify-self-start break-all underline"
                  >
                    {shortUrl(client.url)}
                  </a>
                </div>
                <Button
                  onClick={() => {
                    setSent(false);
                    setMail(advices(client)[0]?.[1] ?? 'welcome');
                  }}
                >
                  {t.write}
                </Button>
              </header>
              {sent && (
                <p role="status" className="bg-ok-soft rounded-xl p-4">
                  {clientsTexts.mail.sent}
                </p>
              )}
              <Tabs<string>
                label={client.name}
                options={{
                  ...rest,
                  ...(sees && { plan }),
                  ...(client.support && {
                    support: client.tickets ? `${tickets} (${String(client.tickets)})` : tickets,
                  }),
                }}
                value={tab}
                count={undefined}
                onChange={(next) => setTab(next as Tab)}
              />
              {tab === 'summary' && (
                <Summary
                  {...part}
                  edits={admin.permissions.includes('institutions.edit')}
                  onWrite={(template) => {
                    setSent(false);
                    setMail(template);
                  }}
                />
              )}
              {tab === 'activity' && <Activity {...part} />}
              {tab === 'contacts' && (
                <section className={box}>
                  <h2 className="text-2xl font-bold">{t.people(client.name)}</h2>
                  {client.administrators.length > 0 && (
                    <ul className="divide-line divide-y">
                      {client.administrators.map((a) => (
                        <li key={a.email} className="grid py-2">
                          <span className="break-words">
                            <strong>{a.name}</strong>, {t.administers.toLowerCase()}
                          </span>
                          <a href={`mailto:${a.email}`} className="text-muted break-all">
                            {a.email}
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Contacts
                    items={client.contacts}
                    save={(row, draft) => clientsApi.contact(id, row, draft)}
                    drop={(row) => clientsApi.drop(id, 'contacts', row)}
                    onSaved={setData}
                  />
                </section>
              )}
              {tab === 'plan' && <OneClient id={id} admin={admin} inside />}
              {tab === 'support' && client.support && (
                <section className={box}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-2xl font-bold">{t.tabs.support}</h2>
                    <Link to="/soporte" className="text-brand-ink font-semibold underline">
                      {t.toSupport}
                    </Link>
                  </div>
                  {client.support.length === 0 ? (
                    <p>{t.noTickets}</p>
                  ) : (
                    <ul className="divide-line divide-y">
                      {client.support.map((k) => (
                        <li
                          key={k.id}
                          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5"
                        >
                          <span className="grid min-w-0">
                            <Link
                              to={`/soporte/${k.id}`}
                              className="text-brand-ink font-semibold break-words underline"
                            >
                              {k.subject}
                            </Link>
                            <span className="text-muted">
                              {k.code}, {soon(k.at)}
                            </span>
                          </span>
                          <Tag warn={k.status === 'OPEN' || k.status === 'IN_PROGRESS'}>
                            {support.desk.statuses[k.status]}
                          </Tag>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
              {mail && (
                <ClientMail
                  client={client}
                  template={mail}
                  onSent={(next) => {
                    setData(next);
                    setMail(null);
                    setSent(true);
                  }}
                  onClose={() => setMail(null)}
                />
              )}
            </>
          );
        }}
      </Loaded>
    </section>
  );
}

function Summary({
  client,
  edits,
  onWrite,
  onSaved,
}: Part & { edits: boolean; onWrite: (template: Template) => void }) {
  const reasons = why(client);
  const next = advices(client);
  const percent = percentIn(client);
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="grid gap-4">
        <section className={box}>
          <h2 className="text-2xl font-bold">{t.how}</h2>
          {reasons.length === 0 ? (
            <p className="bg-ok-soft rounded-xl px-4 py-3">{t.well}</p>
          ) : (
            <ul className="grid gap-2">
              {reasons.map((reason) => (
                <li
                  key={reason}
                  className={`rounded-xl px-4 py-3 ${client.health === 'RISK' ? 'bg-bad-soft' : 'bg-warn-soft'}`}
                >
                  {reason}.
                </li>
              ))}
            </ul>
          )}
          {enrolled(client) === 0 ? (
            <p className="text-muted">{t.noStudents}</p>
          ) : (
            <div className="grid gap-1.5">
              <p className="flex flex-wrap justify-between gap-x-3">
                <span className="font-semibold">{t.entered}</span>
                <span className="tabular-nums">{percent} %</span>
              </p>
              <span aria-hidden="true" className="bg-line h-2.5 overflow-hidden rounded-full">
                <span
                  className={`block h-full ${percent < 50 ? 'bg-warn' : 'bg-brand'}`}
                  style={{ width: `${String(percent)}%` }}
                />
              </span>
            </div>
          )}
          <Usage of={{ key: 'STUDENTS', ...client.students }} name={t.inPlan} />
        </section>
        {next.length > 0 && (
          <section className={box}>
            <h2 className="text-2xl font-bold">{t.advice}</h2>
            <ul className="divide-line divide-y">
              {next.map(([text, template]) => (
                <li key={text} className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <strong>{text}</strong>
                  <Button
                    look="plain"
                    aria-label={`${t.write}: ${text}`}
                    onClick={() => onWrite(template)}
                  >
                    {t.write}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <div className="grid gap-4">
        <section className={box}>
          <h2 className="text-2xl font-bold">{clientsTexts.task.title}</h2>
          <ClientTasks client={client} onSaved={onSaved} />
        </section>
        <Data client={client} edits={edits} onSaved={onSaved} />
      </div>
    </div>
  );
}

/** Quién lo atiende, sus etiquetas y su plan. Se guarda al elegir. */
function Data({ client, edits, onSaved }: Part & { edits: boolean }) {
  const [other, setOther] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const { plan, tags } = client;
  const save = async (change: { owner_id?: string | null; tags?: string[] }) => {
    setBusy(true);
    setProblem(null);
    try {
      onSaved(await clientsApi.save(client.id, { owner_id: client.owner_id, tags, ...change }));
      setOther('');
    } catch (e) {
      const { fields, message } = asApiError(e);
      setProblem(Object.values(fields)[0] ?? message);
    }
    setBusy(false);
  };
  const extra = other.trim();
  const add = () => {
    if (extra && !tags.includes(extra)) void save({ tags: [...tags, extra] });
  };
  return (
    <section className={box}>
      <h2 className="text-2xl font-bold">{t.data}</h2>
      {problem && <Notice>{problem}</Notice>}
      <Select
        label={t.owner}
        disabled={busy}
        options={{
          '': t.nobody,
          ...Object.fromEntries(client.people.map((p) => [p.id, p.name])),
          // Quien lo atendía y ya no ve el CRM sigue diciendo su nombre
          ...(client.owner_id && client.owner && { [client.owner_id]: client.owner }),
        }}
        value={client.owner_id ?? ''}
        onChange={(e) => void save({ owner_id: e.target.value || null })}
      />
      <div className="grid gap-2">
        <span className="font-semibold">{t.tags}</span>
        <div role="group" aria-label={t.tags} className="flex flex-wrap gap-2">
          {[...new Set([...clientsTexts.tagChoices, ...tags])].map((tag) => {
            const on = tags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={on}
                disabled={busy}
                onClick={() =>
                  void save({ tags: on ? tags.filter((x) => x !== tag) : [...tags, tag] })
                }
                className="border-line aria-pressed:bg-soft aria-pressed:border-brand rounded-full border-2 px-3.5 font-semibold max-lg:min-h-11 lg:min-h-9"
              >
                {tag}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <Field
              label={t.otherTag}
              value={other}
              maxLength={40}
              onChange={(e) => setOther(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') add();
              }}
            />
          </div>
          <Button look="plain" disabled={busy || extra === ''} onClick={add}>
            {t.addTag}
          </Button>
        </div>
      </div>
      <p className="text-muted">
        {t.since(day(client.created_at))}{' '}
        {plan?.ends_on &&
          !client.suspended &&
          (plan.trial
            ? t.trialEnds(plan.ends_on)
            : t.renews(plan.ends_on, plan.price, plan.period))}
      </p>
      {edits && (
        <Button look="plain" className="justify-self-start" onClick={() => setClosing(true)}>
          {client.suspended ? t.recover : t.leave}
        </Button>
      )}
      {closing &&
        (client.suspended ? (
          <Confirm
            title={t.recoverAsk(client.name)}
            detail={t.recoverAbout}
            action={t.recover}
            onConfirm={async () => {
              await api.changeStatus(client.id, 'reactivate', t.recovered);
              onSaved(await clientsApi.open(client.id)(new AbortController().signal));
            }}
            onClose={() => setClosing(false)}
          />
        ) : (
          <Leave client={client} onSaved={onSaved} onClose={() => setClosing(false)} />
        ))}
    </section>
  );
}

function Leave({ client, onSaved, onClose }: Part & { onClose: () => void }) {
  const [reason, setReason] = useState(t.whys[0] ?? '');
  const [detail, setDetail] = useState('');
  const form = useSubmit(async () => {
    const extra = detail.trim();
    await api.changeStatus(client.id, 'suspend', extra ? `${reason}. ${extra}` : reason);
    onSaved(await clientsApi.open(client.id)(new AbortController().signal));
    onClose();
  });
  return (
    <Form title={t.leaveAsk(client.name)} action={t.leave} form={form} onClose={onClose}>
      <p>{t.leaveAbout}</p>
      <Select
        label={t.why}
        options={Object.fromEntries(t.whys.map((w) => [w, w]))}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Field
        label={t.detail}
        value={detail}
        maxLength={200}
        error={form.fields.reason}
        onChange={(e) => setDetail(e.target.value)}
      />
    </Form>
  );
}

const KINDS = ['CALL', 'MEETING', 'WHATSAPP', 'EMAIL', 'NOTE'] as const satisfies NoteKind[];

function Activity({ client, onSaved }: Part) {
  const a = clientsTexts.activity;
  const [kind, setKind] = useState<NoteKind>('CALL');
  const [body, setBody] = useState('');
  const form = useSubmit(async () => {
    onSaved(await clientsApi.note(client.id, { kind, body }));
    setBody('');
  });
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <form onSubmit={form.onSubmit} className={box} noValidate>
        <h2 className="text-2xl font-bold">{a.title}</h2>
        {form.message && <Notice>{form.message}</Notice>}
        <div role="group" aria-label={a.kind} className="flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={k === kind}
              onClick={() => setKind(k)}
              className="bg-soft aria-pressed:bg-side aria-pressed:text-side-ink rounded-button min-h-11 px-4 font-semibold"
            >
              {k === 'EMAIL' ? leads.tasks.EMAIL : leads.noteKinds[k]}
            </button>
          ))}
        </div>
        <TextArea
          label={a.what}
          rows={4}
          value={body}
          maxLength={4000}
          error={form.fields.body}
          onChange={(e) => setBody(e.target.value)}
        />
        <Button type="submit" className="justify-self-start" disabled={form.busy}>
          {a.save}
        </Button>
      </form>
      <section className={box}>
        <h2 className="text-2xl font-bold">{a.history}</h2>
        {client.notes.length === 0 && <Empty>{a.none}</Empty>}
        <ul className="divide-line divide-y">
          {client.notes.map((n) => (
            <li key={n.id} className="grid gap-0.5 py-3 first:pt-0">
              <p className="break-words whitespace-pre-line">{n.body}</p>
              <p className="text-muted text-[0.9375rem]">
                {n.kind === 'EMAIL' ? leads.tasks.EMAIL : leads.noteKinds[n.kind]}, {n.author},{' '}
                {soon(n.at)}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
