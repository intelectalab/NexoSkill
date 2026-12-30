import { type ReactNode, useEffect, useRef, useState } from 'react';

import { plainDay, when } from '../dates';
import { asApiError } from '../http';
import { Tabs } from '../support/Tabs';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { Select } from '../ui/Select';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import type { CrmSetup, LeadChange, LeadsApi, NoteKind, OpenLead } from './api';
import { DataForm } from './DataForm';
import { type Aim, FirstSteps } from './FirstSteps';
import { Form } from './Form';
import { Lost } from './Lost';
import { NextTag, titleOf, underOf } from './look';
import { Contacts, FileList, Proposals, TaskForm, Tasks } from './Parts';
import { texts, type Whose, whatsappUrl } from './texts';

const t = texts.card;
type Tab = keyof typeof t.tabs;
type Doing = 'mail' | 'meeting' | 'next' | 'remove' | 'trial' | 'client' | { lose: string };
/** Cómo se crea el aula de un prospecto. Solo en NexoSkill. */
export type MakeClient = (
  lead: OpenLead,
  trial: boolean,
  onDone: (lead: OpenLead) => void,
  onClose: () => void,
) => ReactNode;

const pill =
  'rounded-button inline-flex min-h-11 items-center px-4 font-semibold no-underline border-2';

/** Todo lo de un prospecto: con quién se habla, qué pasó y qué sigue. */
export function LeadCard({
  id,
  api,
  setup,
  whose,
  makeClient,
  first = false,
  onChanged,
  onClose,
}: {
  id: string;
  api: LeadsApi;
  setup: CrmSetup;
  whose: Whose;
  makeClient: MakeClient | null;
  /** Es el primero que se registra: se señala qué datos mueven el tablero. */
  first?: boolean;
  onChanged: () => void;
  onClose: () => void;
}) {
  const [lead, error, setLead] = useLoad((signal) => api.open(id, signal), id);
  const [tab, setTab] = useState<Tab>('activity');
  const [note, setNote] = useState<NoteKind>('NOTE');
  const [doing, setDoing] = useState<Doing | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const update = (next: OpenLead) => {
    setLead(next);
    onChanged();
  };
  const change = async (body: LeadChange) => {
    setProblem(null);
    try {
      update(await api.change(id, body));
    } catch (e) {
      const { fields, message } = asApiError(e);
      setProblem(Object.values(fields)[0] ?? message);
    }
  };
  const done = () => setDoing(null);
  const [guiding, setGuiding] = useState(first);
  const [aim, setAim] = useState<{ what: Aim } | null>(null);
  const page = useRef<HTMLDivElement>(null);
  // Cada vez que se toca, también si ya se estaba en esa pestaña
  useEffect(() => {
    if (aim) page.current?.querySelector<HTMLElement>(`[data-aim="${aim.what}"] input`)?.focus();
  }, [aim]);
  const chat = lead?.phone && !lead.no_contact ? whatsappUrl(lead.phone_full ?? lead.phone) : null;
  const stage = setup.stages.find((s) => s.id === lead?.stage_id);
  const closed = stage?.kind === 'WON' || stage?.kind === 'LOST';
  // Después de llamar o escribir, queda listo para anotar cómo fue
  const jot = (kind: NoteKind) => {
    setTab('activity');
    setNote(kind);
  };

  if (lead && doing === 'remove')
    return (
      <Confirm
        title={texts.removeAsk}
        detail={texts.removeDetail}
        action={texts.removeYes}
        onConfirm={async () => {
          await api.remove(id);
          onChanged();
          onClose();
        }}
        onClose={done}
      />
    );
  return (
    <Dialog title={lead ? titleOf(lead, whose) : texts.title} size="side" onClose={onClose}>
      <Loaded value={lead} error={error}>
        {(shown) => (
          <div ref={page} className="grid grid-cols-[minmax(0,1fr)] gap-5">
            <p className="text-muted -mt-3 break-words">
              {[
                underOf(shown, whose),
                shown.kind && texts.kinds[shown.kind],
                shown.company,
                shown.city,
                shown.campaign?.campaign && `${texts.data.came} «${shown.campaign.campaign}»`,
                shown.size !== null && t.students(shown.size),
                shown.uses_now && t.uses(shown.uses_now),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <div className="flex flex-wrap gap-2">
              {shown.phone && !shown.no_contact && (
                <a
                  href={`tel:${shown.phone.replace(/[^\d+]/g, '')}`}
                  onClick={() => jot('CALL')}
                  className={`${pill} bg-brand text-on-brand border-brand`}
                >
                  {t.call}
                </a>
              )}
              {chat && (
                <a
                  href={chat}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => jot('WHATSAPP')}
                  className={`${pill} border-line hover:bg-soft`}
                >
                  {t.whatsapp}
                </a>
              )}
              {shown.email && !shown.no_contact && (
                <Button look="plain" className="min-h-11! px-4!" onClick={() => setDoing('mail')}>
                  {t.mail}
                </Button>
              )}
              {!closed && (
                <Button
                  look="plain"
                  className="min-h-11! px-4!"
                  onClick={() => setDoing('meeting')}
                >
                  {whose === 'platform' ? t.demo : t.meeting}
                </Button>
              )}
              {makeClient && shown.client_id === null && stage?.kind !== 'LOST' && (
                <Button
                  look="plain"
                  className="min-h-11! px-4!"
                  onClick={() => setDoing(stage?.kind === 'WON' ? 'client' : 'trial')}
                >
                  {stage?.kind === 'WON' ? t.wonClient : texts.words.platform.client}
                </Button>
              )}
            </div>
            <About lead={shown} whose={whose} path={api.path} won={stage?.kind === 'WON'} />
            {guiding && (
              <FirstSteps
                lead={shown}
                onAim={(what) => {
                  if (what === 'next') return setDoing('next');
                  setTab(what === 'amount' ? 'data' : 'activity');
                  setAim({ what });
                }}
                onClose={() => setGuiding(false)}
              />
            )}
            {problem && <Notice>{problem}</Notice>}
            <Tabs
              label={titleOf(shown, whose)}
              options={t.tabs}
              value={tab}
              count={undefined}
              onChange={setTab}
            />
            {tab === 'activity' && (
              <>
                <div data-saved className="grid gap-4 sm:grid-cols-3">
                  <Select
                    label={t.stage}
                    options={Object.fromEntries(setup.stages.map((s) => [s.id, s.name]))}
                    value={shown.stage_id}
                    onChange={(e) => {
                      const to = e.target.value;
                      if (setup.stages.find((s) => s.id === to)?.kind === 'LOST')
                        setDoing({ lose: to });
                      else void change({ stage_id: to });
                    }}
                  />
                  <Select
                    label={t.owner}
                    options={{
                      '': texts.filters.nobody,
                      ...(shown.owner_id !== null && { [shown.owner_id]: shown.owner ?? '' }),
                      ...Object.fromEntries(setup.people.map((p) => [p.id, p.name])),
                    }}
                    value={shown.owner_id ?? ''}
                    onChange={(e) => void change({ owner_id: e.target.value || null })}
                  />
                  <div data-aim="close">
                    <Field
                      key={shown.close_on}
                      label={t.closeOn}
                      type="date"
                      defaultValue={shown.close_on ?? ''}
                      onBlur={(e) => {
                        if (e.target.value !== (shown.close_on ?? ''))
                          void change({ close_on: e.target.value });
                      }}
                    />
                  </div>
                </div>
                {!closed && (
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <strong>{t.next}:</strong>
                    {shown.next === null ? (
                      // Un estado no se puede tocar; lo que falta hacer, sí
                      <Button
                        look="plain"
                        className="min-h-11! px-4!"
                        onClick={() => setDoing('next')}
                      >
                        {t.addNext}
                      </Button>
                    ) : (
                      <NextTag step={shown.next} />
                    )}
                  </p>
                )}
                <NoteForm
                  key={shown.notes.length}
                  lead={shown}
                  api={api}
                  setup={setup}
                  kind={note}
                  onKind={setNote}
                  onSaved={(next) => {
                    setNote('NOTE');
                    update(next);
                  }}
                />
                <Activity lead={shown} />
              </>
            )}
            {tab === 'data' && (
              <DataForm lead={shown} api={api} setup={setup} whose={whose} onSaved={update} />
            )}
            {tab === 'contacts' && (
              <Contacts
                parts
                items={shown.contacts}
                save={(row, draft) => api.put(id, 'contacts', row, draft)}
                drop={(row) => api.drop(id, 'contacts', row)}
                onSaved={update}
              />
            )}
            {tab === 'tasks' && <Tasks lead={shown} api={api} onSaved={update} />}
            {tab === 'files' && <FileList lead={shown} />}
            {tab === 'proposals' && <Proposals lead={shown} api={api} onSaved={update} />}
            {/* Lejos de «Guardar»: no se toca por error lo que no tiene vuelta */}
            <button
              type="button"
              onClick={() => setDoing('remove')}
              className="text-bad mt-10 min-h-11 justify-self-end font-semibold underline"
            >
              {texts.remove}
            </button>
            {doing === 'mail' && <Mail lead={shown} api={api} onSaved={update} onClose={done} />}
            {doing === 'meeting' && (
              <TaskForm
                lead={shown}
                api={api}
                task={null}
                meeting={whose === 'platform' ? texts.todo.demo : texts.todo.meeting}
                onSaved={update}
                onClose={done}
              />
            )}
            {doing === 'next' && (
              <TaskForm lead={shown} api={api} task={null} onSaved={update} onClose={done} />
            )}
            {typeof doing === 'object' && doing && (
              <Lost
                hint={texts.words[whose].lostHint}
                onSave={async (reason) => {
                  update(await api.change(id, { stage_id: doing.lose, lost_reason: reason }));
                  done();
                }}
                onClose={done}
              />
            )}
            {(doing === 'trial' || doing === 'client') &&
              makeClient?.(
                shown,
                doing === 'trial',
                (next) => {
                  update(next);
                  done();
                },
                done,
              )}
          </div>
        )}
      </Loaded>
    </Dialog>
  );
}

/** Lo que hay que saber antes de escribirle. */
function About({
  lead,
  whose,
  path,
  won,
}: {
  lead: OpenLead;
  whose: Whose;
  path: string;
  won: boolean;
}) {
  const lines = [
    lead.lost_reason && t.lost(lead.lost_reason),
    lead.client_id && (lead.trial_until ? t.trial(plainDay(lead.trial_until)) : t.client),
    won && whose === 'institution' && t.wonInstitution,
    lead.no_contact ? t.noContact : lead.consented ? null : t.notConsented,
  ].filter(Boolean);
  if (lines.length === 0 && lead.twins.length === 0) return null;
  return (
    <div className="bg-soft grid gap-1 rounded-xl p-4">
      {lines.map((line) => (
        <p key={String(line)} className="break-words">
          {line}
        </p>
      ))}
      {lead.twins.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-3">
          <strong>{t.twins}</strong>
          {lead.twins.map((twin) => (
            <Link
              key={twin.id}
              to={`${path}/${twin.id}`}
              className="text-brand-ink inline-flex min-h-11 items-center font-semibold break-words underline"
            >
              {titleOf(twin, whose)}
            </Link>
          ))}
        </p>
      )}
    </div>
  );
}

function NoteForm({
  lead,
  api,
  setup,
  kind,
  onKind,
  onSaved,
}: {
  lead: OpenLead;
  api: LeadsApi;
  setup: CrmSetup;
  kind: NoteKind;
  onKind: (kind: NoteKind) => void;
  onSaved: (next: OpenLead) => void;
}) {
  const n = texts.note;
  const [body, setBody] = useState('');
  const [minutes, setMinutes] = useState('');
  const [tell, setTell] = useState<string[]>([]);
  /** Qué sigue: se sabe justo al anotar cómo fue. */
  const [then, setThen] = useState({ title: '', on: '' });
  const [noted, setNoted] = useState<OpenLead | null>(null);
  const form = useSubmit(async () => {
    // Si solo falló lo que sigue, la nota ya está: no se escribe dos veces
    let next = noted ?? (await api.note(lead.id, { body, kind, minutes, tell }));
    if (then.title.trim() !== '' || then.on !== '') {
      setNoted(next);
      next = await api.put(lead.id, 'tasks', null, { ...then, kind: 'TASK' });
    }
    onSaved(next);
  });
  const others = setup.people.filter((p) => p.id !== setup.me);
  const timed = kind === 'CALL' || kind === 'MEETING';
  return (
    <form
      onSubmit={form.onSubmit}
      noValidate
      className="grid grid-cols-[minmax(0,1fr)] gap-3"
      aria-label={n.label}
    >
      {form.message && <Notice>{form.message}</Notice>}
      <TextEditor
        label={n.label}
        hint={n.hint}
        rows={3}
        maxLength={4000}
        value={body}
        error={form.fields.body}
        onChange={setBody}
      />
      {others.length > 0 && (
        <fieldset className="flex flex-wrap items-center gap-x-5">
          <legend className="float-left mr-4 font-semibold">{n.tell}</legend>
          {others.map((p) => (
            <label key={p.id} className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                className="accent-brand size-5"
                checked={tell.includes(p.id)}
                onChange={(e) =>
                  setTell(e.target.checked ? [...tell, p.id] : tell.filter((x) => x !== p.id))
                }
              />
              {p.name}
            </label>
          ))}
        </fieldset>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Select
          label={n.kind}
          options={{
            NOTE: texts.noteKinds.NOTE,
            CALL: texts.noteKinds.CALL,
            WHATSAPP: texts.noteKinds.WHATSAPP,
            EMAIL: texts.tasks.EMAIL,
            MEETING: texts.noteKinds.MEETING,
          }}
          value={kind}
          onChange={(e) => onKind(e.target.value as NoteKind)}
        />
        {timed && (
          <div className="w-28">
            <Field
              label={n.minutes}
              inputMode="numeric"
              maxLength={3}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              error={form.fields.minutes}
            />
          </div>
        )}
        {lead.next === null && (
          <>
            <div className="min-w-44 flex-1">
              <Field
                label={n.then}
                maxLength={160}
                placeholder={n.thenExample}
                value={then.title}
                onChange={(e) => setThen({ ...then, title: e.target.value })}
                error={form.fields.title}
              />
            </div>
            <Field
              label={texts.todo.on}
              type="date"
              value={then.on}
              onChange={(e) => setThen({ ...then, on: e.target.value })}
              error={form.fields.on}
            />
          </>
        )}
        <Button type="submit" disabled={form.busy || body.trim() === ''}>
          {n.save}
        </Button>
      </div>
    </form>
  );
}

function Activity({ lead }: { lead: OpenLead }) {
  const n = texts.note;
  const box = 'border-line grid grid-cols-[minmax(0,1fr)] gap-1 rounded-xl border p-3 sm:p-4';
  return (
    <ul className="grid gap-3">
      {lead.notes.map((note) =>
        note.kind === 'SYSTEM' ? (
          <li key={note.id} className="text-muted px-1 text-[0.9375rem] break-words">
            {note.body} {note.author} · {when(note.at)}
          </li>
        ) : (
          <li key={note.id} className={box}>
            <p className="text-muted text-[0.9375rem]">
              <strong className="text-ink">{texts.noteKinds[note.kind]}</strong>{' '}
              {[when(note.at), note.minutes && n.lasted(note.minutes), note.author]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <RichText text={note.body} />
          </li>
        ),
      )}
      <li className={box}>
        <p className="text-muted text-[0.9375rem]">
          <strong className="text-ink">
            {lead.origin ? texts.origins[lead.origin] : texts.sources[lead.source]}
          </strong>{' '}
          {when(lead.at)}
        </p>
        {lead.message && <p className="break-words whitespace-pre-line">{lead.message}</p>}
      </li>
    </ul>
  );
}

function Mail({
  lead,
  api,
  onSaved,
  onClose,
}: {
  lead: OpenLead;
  api: LeadsApi;
  onSaved: (next: OpenLead) => void;
  onClose: () => void;
}) {
  const m = texts.mail;
  const [mail, setMail] = useState({ subject: '', body: '' });
  const form = useSubmit(async () => {
    onSaved(await api.mail(lead.id, mail));
    onClose();
  });
  return (
    <Form title={m.title(lead.name)} action={m.send} form={form} wide onClose={onClose}>
      <p className="text-muted">
        {lead.email}. {m.about}
      </p>
      <Field
        label={m.subject}
        maxLength={150}
        value={mail.subject}
        autoFocus
        onChange={(e) => setMail({ ...mail, subject: e.target.value })}
        error={form.fields.subject}
      />
      <TextEditor
        label={m.body}
        rows={6}
        maxLength={4000}
        value={mail.body}
        onChange={(body) => setMail((now) => ({ ...now, body }))}
        error={form.fields.body}
      />
    </Form>
  );
}
