import { Cancel } from '../ui/Cancel';
import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';

import { ago, when } from '../dates';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Menu } from '../ui/Menu';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { Select } from '../ui/Select';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import type { DeskApi, DeskSetup, OpenDeskTicket, Priority, Status, TicketChange } from './api';
import { Ask, wordsOf } from './Ask';
import { DueTag, PriorityTag } from './look';
import { texts } from './texts';
import { VisitState } from './VisitAsk';

const t = texts.desk;
type Doing = 'merge' | 'pass' | 'tags' | 'course' | 'raise' | 'visit';

export function TicketView({
  api,
  id,
  setup,
  onTag,
  onChanged,
}: {
  api: DeskApi;
  id: string;
  setup: DeskSetup | null;
  onTag: (tag: string) => void;
  /** La lista de al lado ya no dice la verdad. */
  onChanged: () => void;
}) {
  const [ticket, error, setTicket] = useLoad((signal) => api.open(id, signal), id);
  return (
    <article className="border-line bg-surface grid grid-cols-[minmax(0,1fr)] gap-5 rounded-2xl border p-4 sm:p-5">
      <Link
        to="/soporte"
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold lg:hidden"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {t.back}
      </Link>
      <Loaded value={ticket} error={error}>
        {(open) => (
          <Open
            api={api}
            ticket={open}
            setup={setup}
            onTag={onTag}
            onChange={(next) => {
              setTicket(next);
              onChanged();
            }}
            onGone={onChanged}
          />
        )}
      </Loaded>
    </article>
  );
}

function Open({
  api,
  ticket,
  setup,
  onTag,
  onChange,
  onGone,
}: {
  api: DeskApi;
  ticket: OpenDeskTicket;
  setup: DeskSetup | null;
  onTag: (tag: string) => void;
  onChange: (next: OpenDeskTicket) => void;
  onGone: () => void;
}) {
  const [doing, setDoing] = useState<Doing | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const change = (next: TicketChange) => {
    setProblem(null);
    api.change(ticket.id, next).then(onChange, (e: unknown) => {
      setProblem(e instanceof Error ? e.message : null);
    });
  };
  const areas = Object.fromEntries((setup?.areas ?? []).map((a) => [a.id, a.name]));
  const people = Object.fromEntries((setup?.people ?? []).map((p) => [p.id, p.name]));
  const { CLOSED, ...settable } = t.statuses;
  const actions: { label: string; run: () => void }[] = [
    { label: t.pass, run: () => setDoing('pass') },
    { label: t.tags, run: () => setDoing('tags') },
    ...(api.platform
      ? ticket.status === 'CLOSED'
        ? []
        : [{ label: texts.visit.ask, run: () => setDoing('visit') }]
      : [
          { label: t.link, run: () => setDoing('course') },
          { label: t.raise, run: () => setDoing('raise') },
        ]),
    ...(ticket.others.length > 0 ? [{ label: t.merge, run: () => setDoing('merge') }] : []),
  ];
  const back = { ticket, onDone: onChange, onClose: () => setDoing(null) };
  return (
    <>
      <header className="flex items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1.5">
          <h2 className="text-2xl font-bold break-words">{ticket.subject}</h2>
          <p className="text-muted break-words">
            {ticket.code} · {ticket.who}
            {ticket.author !== ticket.who && ` · ${t.by(ticket.author)}`}
          </p>
          <p className="flex flex-wrap items-center gap-2">
            <PriorityTag of={ticket.priority} />
            <DueTag ticket={ticket} />
            {ticket.course && <span className="text-muted break-words">{ticket.course}</span>}
            {ticket.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onTag(tag)}
                className="text-brand-ink min-h-8 px-1 font-semibold underline"
              >
                {tag}
              </button>
            ))}
          </p>
        </div>
        {ticket.merged_into === null && <Menu label={t.actions} actions={actions} />}
      </header>
      {problem && <Notice>{problem}</Notice>}
      {ticket.merged_into ? (
        <p className="bg-warn-soft rounded-xl p-4">
          {t.merged(ticket.merged_into.code)}{' '}
          <Link to={`/soporte/${ticket.merged_into.id}`} className="font-semibold underline">
            {t.openIt}
          </Link>
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Select
            label={t.area}
            options={ticket.area_id ? areas : { '': t.noArea, ...areas }}
            value={ticket.area_id ?? ''}
            onChange={(e) => change({ area_id: e.target.value })}
          />
          <Select
            label={t.priority}
            options={t.priorities}
            value={ticket.priority}
            onChange={(e) => change({ priority: e.target.value as Priority })}
          />
          <Select
            label={t.status}
            options={ticket.status === 'CLOSED' ? { CLOSED, ...settable } : settable}
            value={ticket.status}
            onChange={(e) => change({ status: e.target.value as Status })}
          />
          <Select
            label={t.assignee}
            options={{
              '': t.nobody,
              ...(ticket.assignee_id && { [ticket.assignee_id]: ticket.assignee ?? '' }),
              ...people,
            }}
            value={ticket.assignee_id ?? ''}
            onChange={(e) => change({ assignee_id: e.target.value || null })}
          />
        </div>
      )}
      {ticket.others.length > 0 && (
        <p className="text-muted">
          {t.others(ticket.others.length)}{' '}
          {ticket.others.slice(0, 5).map((o) => (
            <span key={o.id}>
              <Link to={`/soporte/${o.id}`} className="text-brand-ink underline">
                {o.code} {o.subject}
              </Link>{' '}
            </span>
          ))}
        </p>
      )}
      {api.platform && (
        <VisitState
          key={`visita-${String(ticket.messages.length)}`}
          id={ticket.id}
          asking={doing === 'visit'}
          onClose={() => setDoing(null)}
        />
      )}
      <ul className="grid gap-3">
        {ticket.messages.map((m, i) => (
          <li
            key={m.id}
            className={`grid grid-cols-[minmax(0,1fr)] gap-1.5 rounded-xl border p-4 ${
              m.internal
                ? 'bg-warn-soft border-warn/40'
                : m.staff
                  ? 'bg-soft border-transparent'
                  : 'border-line'
            }`}
          >
            <p className="text-muted text-[0.9375rem]">
              {m.internal && <strong className="text-ink">{t.internal} </strong>}
              {m.internal && `${t.internalNote} · `}
              <strong className="text-ink break-words">{m.mine ? texts.you : m.author}</strong>{' '}
              <time dateTime={m.at} title={when(m.at)}>
                {ago(m.at)}
              </time>
            </p>
            <RichText text={m.body} />
            {i === 0 && (ticket.browser !== null || ticket.page !== null) && (
              <p className="text-muted text-[0.9375rem]">
                {[ticket.browser, ticket.page].filter(Boolean).join(' · ')}
              </p>
            )}
          </li>
        ))}
      </ul>
      {ticket.rating !== null && (
        <p className="bg-ok-soft rounded-xl p-4">
          <strong>{t.rating(ticket.rating)}</strong>
          {ticket.rating_note && `: ${ticket.rating_note}`}
        </p>
      )}
      {ticket.merged_into === null && (
        <Compose
          key={ticket.messages.length}
          api={api}
          ticket={ticket}
          setup={setup}
          onChange={onChange}
        />
      )}
      {ticket.events.length > 0 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
            {t.history} ({ticket.events.length})
          </summary>
          <ul className="border-line grid gap-2 border-l-2 pl-4">
            {ticket.events.map((e) => (
              <li key={e.id} className="break-words">
                <strong>{e.who || t.asker}</strong>{' '}
                {t.events[e.what](e.before ?? '', e.after ?? '')}
                <span className="text-muted block text-[0.9375rem]">{when(e.at)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {doing === 'merge' && <Merge api={api} {...back} />}
      {doing === 'pass' && setup && <Pass api={api} areas={areas} {...back} onGone={onGone} />}
      {doing === 'tags' && <Tags api={api} {...back} />}
      {doing === 'course' && <Course api={api} {...back} />}
      {doing === 'raise' && (
        <Ask
          title={t.raise}
          about={t.raiseAbout}
          raisedFrom={ticket}
          said={ticket.messages.filter((m) => !m.internal).map((m) => wordsOf(m.body))}
          administrator
          onClose={() => setDoing(null)}
        />
      )}
    </>
  );
}

function Compose({
  api,
  ticket,
  setup,
  onChange,
}: {
  api: DeskApi;
  ticket: OpenDeskTicket;
  setup: DeskSetup | null;
  onChange: (next: OpenDeskTicket) => void;
}) {
  const [internal, setInternal] = useState(false);
  const [body, setBody] = useState('');
  const [tell, setTell] = useState<string[]>([]);
  const send = async (solve: boolean) =>
    onChange(
      await api.say(ticket.id, internal ? { body, internal, tell } : { body, internal, solve }),
    );
  const form = useSubmit(() => send(false));
  const solve = useSubmit(() => send(true));
  const busy = form.busy || solve.busy;
  const others = (setup?.people ?? []).filter((p) => p.id !== setup?.me);
  const replies = setup?.replies ?? [];
  const kind = (note: boolean, name: string) => (
    <button
      type="button"
      aria-pressed={internal === note}
      onClick={() => setInternal(note)}
      className="border-line aria-pressed:bg-brand aria-pressed:text-on-brand aria-pressed:border-brand min-h-11 rounded-xl border px-4 font-semibold"
    >
      {name}
    </button>
  );
  return (
    <form
      onSubmit={form.onSubmit}
      className="grid grid-cols-[minmax(0,1fr)] gap-4"
      aria-label={internal ? t.internal : t.answer}
      noValidate
    >
      <div className="flex flex-wrap gap-2">
        {kind(false, t.answer)}
        {kind(true, t.internal)}
        {replies.length > 0 && !internal && (
          <select
            aria-label={t.replies}
            value=""
            onChange={(e) => {
              const chosen = replies.find((r) => r.id === e.target.value);
              if (chosen) setBody(body.trim() === '' ? chosen.body : `${body}\n\n${chosen.body}`);
            }}
            className="border-line bg-surface min-h-11 max-w-full rounded-xl border px-3"
          >
            <option value="">{t.replies}</option>
            {replies.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
        )}
      </div>
      {(form.message ?? solve.message) && <Notice>{form.message ?? solve.message}</Notice>}
      <TextEditor
        label={internal ? t.yourNote : t.yourAnswer}
        hint={internal ? undefined : t.attach}
        rows={4}
        maxLength={5000}
        value={body}
        onChange={setBody}
        error={form.fields.body ?? solve.fields.body}
      />
      {internal && others.length > 0 && (
        <fieldset className="grid gap-2">
          <legend className="font-semibold">{t.tell}</legend>
          <div className="flex flex-wrap gap-x-5">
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
          </div>
          {form.fields.tell && <p className="text-bad font-semibold">{form.fields.tell}</p>}
        </fieldset>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy}>
          {internal ? t.saveNote : t.send}
        </Button>
        {!internal && (
          <Button look="plain" disabled={busy} onClick={solve.run}>
            {t.sendSolve}
          </Button>
        )}
      </div>
    </form>
  );
}

interface Step {
  api: DeskApi;
  ticket: OpenDeskTicket;
  onDone: (next: OpenDeskTicket) => void;
  onClose: () => void;
}

function Small({
  title,
  action,
  onClose,
  form,
  children,
}: {
  title: string;
  action: string;
  onClose: () => void;
  form: ReturnType<typeof useSubmit>;
  children: React.ReactNode;
}) {
  const problem = form.message ?? Object.values(form.fields)[0];
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {problem && <Notice>{problem}</Notice>}
        {children}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {action}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}

function Merge({ api, ticket, onDone, onClose }: Step) {
  const [into, setInto] = useState(ticket.others[0]?.id ?? '');
  const form = useSubmit(async () => {
    await api.merge(ticket.id, into);
    onDone(await api.open(ticket.id, new AbortController().signal));
    onClose();
  });
  return (
    <Small title={t.merge} action={t.mergeDo} onClose={onClose} form={form}>
      <p>{t.mergeAbout}</p>
      <Select
        label={t.mergeInto}
        options={Object.fromEntries(ticket.others.map((o) => [o.id, `${o.code} ${o.subject}`]))}
        value={into}
        onChange={(e) => setInto(e.target.value)}
      />
    </Small>
  );
}

function Pass({
  api,
  ticket,
  areas,
  onDone,
  onGone,
  onClose,
}: Step & { areas: Record<string, string>; onGone: () => void }) {
  const options = Object.fromEntries(Object.entries(areas).filter(([id]) => id !== ticket.area_id));
  const [area, setArea] = useState(Object.keys(options)[0] ?? '');
  const [note, setNote] = useState('');
  const form = useSubmit(async () => {
    try {
      onDone(await api.change(ticket.id, { area_id: area, note }));
    } catch (e) {
      // Pasó a un área que esta persona no ve
      if ((e as { status?: number }).status !== 404) throw e;
      onGone();
    }
    onClose();
  });
  return (
    <Small title={t.pass} action={t.passDo} onClose={onClose} form={form}>
      <Select
        label={t.area}
        options={options}
        value={area}
        onChange={(e) => setArea(e.target.value)}
      />
      <TextEditor label={t.passNote} rows={3} maxLength={5000} value={note} onChange={setNote} />
    </Small>
  );
}

function Tags({ api, ticket, onDone, onClose }: Step) {
  const [tags, setTags] = useState(ticket.tags.join(', '));
  const form = useSubmit(async () => {
    const list = tags.split(',').map((x) => x.trim());
    onDone(await api.change(ticket.id, { tags: [...new Set(list.filter(Boolean))] }));
    onClose();
  });
  return (
    <Small title={t.tags} action={t.save} onClose={onClose} form={form}>
      <Field
        label={t.tags}
        hint={t.tagsHint}
        value={tags}
        autoFocus
        onChange={(e) => setTags(e.target.value)}
      />
    </Small>
  );
}

function Course({ api, ticket, onDone, onClose }: Step) {
  const [courses, error] = useLoad((signal) => api.courses(signal), 'courses');
  const [course, setCourse] = useState('');
  const form = useSubmit(async () => {
    onDone(await api.change(ticket.id, { course_id: course || null }));
    onClose();
  });
  return (
    <Small title={t.link} action={t.save} onClose={onClose} form={form}>
      <Loaded value={courses} error={error}>
        {(all) => (
          <Select
            label={t.course}
            options={{
              '': t.noCourse,
              ...Object.fromEntries(all.map((c) => [c.id, c.title])),
            }}
            value={course}
            onChange={(e) => setCourse(e.target.value)}
          />
        )}
      </Loaded>
    </Small>
  );
}
