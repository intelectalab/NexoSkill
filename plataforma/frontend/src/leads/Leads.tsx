import { useState } from 'react';

import { day, plainDay, when } from '../dates';
import { card, Tag } from '../participation/common';
import { Pager, Tabs } from '../support/Tabs';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import type { Lead, LeadInput, LeadsApi, OpenLead, Stage } from './api';
import { blankLead } from './AskForm';
import { texts as t, whatsappUrl, type Whose } from './texts';

const link = 'text-brand-ink inline-flex min-h-11 items-center font-semibold underline';

/** Personas interesadas: en qué etapa está cada una y a quién toca escribirle. */
export function Leads({ api, whose }: { api: LeadsApi; whose: Whose }) {
  const words = t.words[whose];
  const [stage, setStage] = useState<Stage>('NEW');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [shown, error] = useLoad(
    (signal) => api.list(stage, query, page, signal),
    `${stage}/${query}/${String(page)}/${String(version)}`,
  );
  const reload = () => setVersion((n) => n + 1);
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-muted max-w-prose text-lg">{words.about}</p>
        <Button onClick={() => setAdding(true)}>{t.add}</Button>
      </div>
      <Tabs
        label={t.stage}
        options={words.stages}
        value={stage}
        count={shown?.counts.NEW}
        onChange={(next) => {
          setStage(next);
          setPage(1);
        }}
      />
      <div className="max-w-md">
        <Field
          label={t.search}
          type="search"
          maxLength={100}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
        />
      </div>
      <Loaded value={shown} error={error}>
        {({ data, meta }) => (
          <>
            {data.length === 0 && (
              <p className="text-lg">{query.trim() === '' ? t.none : t.notFound}</p>
            )}
            <ul className="grid gap-4">
              {data.map((lead) => (
                <Row key={lead.id} lead={lead} onOpen={() => setOpen(lead.id)} />
              ))}
            </ul>
            <Pager page={meta.page} pages={meta.pages} onChange={setPage} />
          </>
        )}
      </Loaded>
      {open !== null && (
        <Detail id={open} api={api} whose={whose} onChange={reload} onClose={() => setOpen(null)} />
      )}
      {adding && (
        <Add
          api={api}
          whose={whose}
          onDone={(lead) => {
            setAdding(false);
            setStage('NEW');
            reload();
            setOpen(lead.id);
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  );
}

function Row({ lead, onOpen }: { lead: Lead; onOpen: () => void }) {
  return (
    <li className={card}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 flex-1 basis-56 gap-1">
          <h2 className="text-xl font-bold break-words">{lead.name}</h2>
          {lead.interest && (
            <p className="break-words">
              {lead.interest}
              {lead.size !== null && ` · ${t.students(lead.size)}`}
            </p>
          )}
          <p className="text-muted">{t.arrived(lead.source === 'WEB', day(lead.at))}</p>
          {lead.next_step && lead.next_on && (
            <p className="font-semibold break-words">
              {t.next(lead.next_step, plainDay(lead.next_on))}
            </p>
          )}
        </div>
        {lead.late && <Tag warn>{t.late}</Tag>}
      </div>
      <Button
        look="plain"
        className="justify-self-start"
        aria-label={`${t.open}: ${lead.name}`}
        onClick={onOpen}
      >
        {t.open}
      </Button>
    </li>
  );
}

interface Own {
  api: LeadsApi;
  whose: Whose;
  onClose: () => void;
}

function Detail({ id, api, whose, onChange, onClose }: Own & { id: string; onChange: () => void }) {
  const [lead, error, setLead] = useLoad((signal) => api.open(id, signal), id);
  const [removing, setRemoving] = useState(false);
  const update = (next: OpenLead) => {
    setLead(next);
    onChange();
  };
  const chat = lead?.phone ? whatsappUrl(lead.phone) : null;
  if (removing)
    return (
      <Confirm
        title={t.removeAsk}
        detail={t.removeDetail}
        action={t.removeYes}
        onConfirm={async () => {
          await api.remove(id);
          onChange();
        }}
        onClose={onClose}
      />
    );
  return (
    <Dialog title={lead?.name ?? t.title} onClose={onClose}>
      <Loaded value={lead} error={error}>
        {(shown) => (
          <div className="grid gap-6">
            <div className="grid gap-1">
              {shown.interest && (
                <p className="font-semibold break-words">
                  {shown.interest}
                  {shown.size !== null && ` · ${t.students(shown.size)}`}
                </p>
              )}
              {(shown.kind ?? shown.origin) && (
                <p className="text-muted">
                  {[shown.kind && t.kinds[shown.kind], shown.origin && t.origins[shown.origin]]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
              {shown.email && (
                <a href={`mailto:${shown.email}`} className={`${link} break-all`}>
                  {shown.email}
                </a>
              )}
              {shown.phone && <p>{shown.phone}</p>}
              {chat && (
                <a href={chat} target="_blank" rel="noopener noreferrer" className={link}>
                  {t.whatsapp}
                </a>
              )}
              {shown.message && (
                <p className="bg-soft rounded-xl p-4 break-words whitespace-pre-line">
                  {shown.message}
                </p>
              )}
              <p className="text-muted">{shown.consented ? t.consented : t.notConsented}</p>
            </div>
            <Follow lead={shown} api={api} whose={whose} onSaved={update} />
            <Notes lead={shown} api={api} onSaved={update} />
            <Button look="plain" className="justify-self-start" onClick={() => setRemoving(true)}>
              {t.remove}
            </Button>
          </div>
        )}
      </Loaded>
    </Dialog>
  );
}

function Follow({
  lead,
  api,
  whose,
  onSaved,
}: {
  lead: OpenLead;
  api: LeadsApi;
  whose: Whose;
  onSaved: (next: OpenLead) => void;
}) {
  const words = t.words[whose];
  const [draft, setDraft] = useState({
    stage: lead.stage,
    next_step: lead.next_step ?? '',
    next_on: lead.next_on ?? '',
  });
  const [saved, setSaved] = useState(false);
  const form = useSubmit(async () => {
    onSaved(await api.change(lead.id, draft));
    setSaved(true);
  });
  const change = (next: Partial<typeof draft>) => {
    setDraft((now) => ({ ...now, ...next }));
    setSaved(false);
  };
  const closed = draft.stage === 'WON' || draft.stage === 'LOST';
  return (
    <form onSubmit={form.onSubmit} noValidate className="border-line grid gap-4 border-t pt-5">
      <h3 className="text-xl font-bold">{t.follow}</h3>
      {form.message && <Notice>{form.message}</Notice>}
      <Select
        label={t.stage}
        options={words.stage}
        value={draft.stage}
        error={form.fields.stage}
        onChange={(e) => change({ stage: e.target.value as Stage })}
      />
      {draft.stage === 'WON' && <p>{words.won}</p>}
      {!closed && (
        <>
          <Field
            label={t.nextStep}
            maxLength={160}
            value={draft.next_step}
            error={form.fields.next_step}
            onChange={(e) => change({ next_step: e.target.value })}
          />
          <Field
            label={t.nextOn}
            type="date"
            value={draft.next_on}
            error={form.fields.next_on}
            onChange={(e) => change({ next_on: e.target.value })}
          />
        </>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={form.busy}>
          {t.save}
        </Button>
        <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
          {saved && t.saved}
        </p>
      </div>
    </form>
  );
}

function Notes({
  lead,
  api,
  onSaved,
}: {
  lead: OpenLead;
  api: LeadsApi;
  onSaved: (next: OpenLead) => void;
}) {
  const [body, setBody] = useState('');
  const form = useSubmit(async () => {
    onSaved(await api.note(lead.id, body));
    setBody('');
  });
  return (
    <section className="border-line grid gap-4 border-t pt-5">
      <h3 className="text-xl font-bold">{t.history}</h3>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-3">
        {form.message && <Notice>{form.message}</Notice>}
        <TextEditor
          label={t.note}
          rows={2}
          maxLength={4000}
          value={body}
          error={form.fields.body}
          onChange={(text) => setBody(text)}
        />
        <Button
          type="submit"
          look="plain"
          disabled={form.busy || body.trim() === ''}
          className="justify-self-start"
        >
          {t.addNote}
        </Button>
      </form>
      {lead.notes.length === 0 ? (
        <p className="text-muted">{t.noNotes}</p>
      ) : (
        <ul className="grid gap-3">
          {lead.notes.map((note, i) => (
            <li key={i} className="grid">
              <RichText text={note.body} />
              <span className="text-muted">
                {note.author} · {when(note.at)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Add({ api, whose, onDone, onClose }: Own & { onDone: (lead: OpenLead) => void }) {
  const words = t.words[whose];
  const [draft, setDraft] = useState(blankLead);
  const form = useSubmit(async () => onDone(await api.add(draft)));
  const field = (name: Exclude<keyof LeadInput, 'consent'>) => ({
    value: draft[name],
    error: form.fields[name],
    onChange: (e: { target: { value: string } }) =>
      setDraft((now) => ({ ...now, [name]: e.target.value })),
  });
  return (
    <Dialog title={t.add} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        {form.message && <Notice>{form.message}</Notice>}
        <Field label={t.name} maxLength={120} {...field('name')} />
        <Field label={t.email} type="email" maxLength={254} {...field('email')} />
        <Field label={t.phone} type="tel" maxLength={20} {...field('phone')} />
        <Field label={t.optional(words.interest)} maxLength={160} {...field('interest')} />
        {words.size && (
          <Field
            label={t.optional(words.size)}
            inputMode="numeric"
            maxLength={7}
            {...field('size')}
          />
        )}
        <TextArea label={t.about} rows={2} maxLength={1000} {...field('message')} />
        <Check
          checked={draft.consent}
          onChange={(e) => setDraft((now) => ({ ...now, consent: e.target.checked }))}
        >
          {t.consentAdd}
        </Check>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.save}
          </Button>
          <Button look="plain" onClick={onClose}>
            {t.cancel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
