import { Pencil, Plus, Trash2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextEditor } from '../ui/TextEditor';
import { useSubmit } from '../ui/useSubmit';
import { Holidays } from './Holidays';
import type { Area, DeskApi, DeskSetup, Priority, Reply } from './api';
import { topics } from './api';
import { span } from './look';
import { Tabs } from './Tabs';
import { texts } from './texts';

const t = texts.desk;
const priorities = Object.keys(t.priorities) as Priority[];

/** Las horas de atención de un día: con ellas, «10 h» se lee «1 día». */
const dayHours = (a: Pick<Area, 'opens' | 'closes'>) => {
  const [open = 0, close = 24] = [a.opens, a.closes].map(
    (x) => Number(x.slice(0, 2)) + Number(x.slice(3, 5)) / 60,
  );
  return Math.max(1, close - open);
};
const daysText = (days: number[]) => {
  const all = [...days].sort((a, b) => a - b);
  const names = all.map((d) => t.dayNames[d - 1] ?? '');
  const run = all.every((d, i) => i === 0 || d === (all[i - 1] ?? 0) + 1);
  return run && names.length > 2 ? `${names[0] ?? ''} a ${names.at(-1) ?? ''}` : names.join(', ');
};
const blank: Area = {
  id: '',
  name: '',
  topics: [],
  share: 'MANUAL',
  days: [1, 2, 3, 4, 5],
  opens: '08:00',
  closes: '18:00',
  hours: { URGENT: 1, HIGH: 4, MEDIUM: 10, LOW: 30 },
  people: [],
  lead_id: null,
};

/** Quién atiende y en cuánto tiempo, lo que se responde seguido y las vacaciones. */
export function Setup({
  api,
  setup,
  edits,
  onChange,
  onClose,
}: {
  api: DeskApi;
  setup: DeskSetup;
  edits: boolean;
  onChange: (next: DeskSetup) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<keyof typeof t.setupTabs>('areas');
  const [area, setArea] = useState<Area | null>(null);
  const [reply, setReply] = useState<Reply | null>(null);
  const [removing, setRemoving] = useState<{ name: string; run: () => Promise<DeskSetup> } | null>(
    null,
  );
  const step = { api, setup, onChange };
  if (area) return <AreaForm {...step} area={area} onClose={() => setArea(null)} />;
  if (reply) return <ReplyForm {...step} reply={reply} onClose={() => setReply(null)} />;
  if (removing)
    return (
      <Confirm
        title={t.removeAsk(removing.name)}
        detail={t.removeAbout}
        action={t.removeDo}
        onConfirm={async () => onChange(await removing.run())}
        onClose={() => setRemoving(null)}
      />
    );
  const tools = (name: string, edit: () => void, remove: () => Promise<DeskSetup>) =>
    edits && (
      <span className="flex justify-end">
        <IconButton label={t.edit(name)} onClick={edit}>
          <Pencil aria-hidden="true" className="size-5" />
        </IconButton>
        <IconButton label={t.remove(name)} onClick={() => setRemoving({ name, run: remove })}>
          <Trash2 aria-hidden="true" className="size-5" />
        </IconButton>
      </span>
    );
  const nameOf = (id: string) => setup.people.find((p) => p.id === id)?.name ?? '';
  const attending = setup.people.filter((p) => setup.areas.some((a) => a.people.includes(p.id)));
  return (
    <Dialog title={t.setup} onClose={onClose} size="full">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        {edits && (
          <Tabs
            label={t.setup}
            options={t.setupTabs}
            value={tab}
            count={undefined}
            onChange={setTab}
          />
        )}
        {tab === 'areas' && (
          <>
            <ul className="divide-line border-line divide-y border-y">
              {setup.areas.map((a) => (
                <li
                  key={a.id}
                  className="grid items-center gap-x-4 gap-y-2 py-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_24rem_auto]"
                >
                  <span className="grid">
                    <strong className="text-lg break-words">{a.name}</strong>
                    <span className="text-muted text-[15px]">
                      {t.openHours(daysText(a.days), a.opens, a.closes)}
                    </span>
                  </span>
                  <span className="break-words">
                    <span className="text-muted block text-[15px]">{t.attends}</span>
                    {a.people.map(nameOf).join(', ') || t.nobodyYet}
                  </span>
                  <dl className="grid grid-cols-4 gap-2">
                    {priorities.map((p) => (
                      <div key={p}>
                        <dt className="text-muted text-[15px]">{t.priorities[p]}</dt>
                        <dd className="font-semibold">{span(a.hours[p] * 60, dayHours(a))}</dd>
                      </div>
                    ))}
                  </dl>
                  {tools(
                    a.name,
                    () => setArea(a),
                    () => api.removeArea(a.id),
                  )}
                </li>
              ))}
            </ul>
            <p className="text-muted">{t.working}</p>
            {edits && (
              <Button look="plain" className="justify-self-start" onClick={() => setArea(blank)}>
                <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.addArea}
              </Button>
            )}
          </>
        )}
        {tab === 'replies' && (
          <>
            {setup.replies.length === 0 && <p>{t.noReplies}</p>}
            <ul className="divide-line divide-y">
              {setup.replies.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                  <strong className="min-w-0 break-words">{r.title}</strong>
                  {tools(
                    r.title,
                    () => setReply(r),
                    () => api.removeReply(r.id),
                  )}
                </li>
              ))}
            </ul>
            <Button
              look="plain"
              className="justify-self-start"
              onClick={() => setReply({ id: '', title: '', body: '' })}
            >
              <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.addReply}
            </Button>
          </>
        )}
        {tab === 'holidays' && <Holidays api={api} list={setup.holidays} onChange={onChange} />}
        {tab === 'away' && (
          <>
            <p className="text-muted">{attending.length === 0 ? t.noStaff : t.awayAbout}</p>
            <ul className="grid gap-3">
              {attending.map((p) => (
                <Away key={p.id} {...step} person={p} />
              ))}
            </ul>
          </>
        )}
        <Button look="plain" className="justify-self-start" onClick={onClose}>
          {t.close}
        </Button>
      </div>
    </Dialog>
  );
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full"
    >
      {children}
    </button>
  );
}

interface Step {
  api: DeskApi;
  setup: DeskSetup;
  onChange: (next: DeskSetup) => void;
}

function Away({ api, onChange, person }: Step & { person: DeskSetup['people'][number] }) {
  const [until, setUntil] = useState(person.away_until ?? '');
  const form = useSubmit(async () => onChange(await api.away(person.id, until || null)));
  return (
    <li>
      <form onSubmit={form.onSubmit} className="flex flex-wrap items-end gap-3" noValidate>
        <Field
          label={t.awayUntil(person.name)}
          type="date"
          value={until}
          onChange={(e) => setUntil(e.target.value)}
          error={form.fields.away_until ?? form.message ?? undefined}
        />
        <Button
          type="submit"
          look="plain"
          disabled={form.busy || until === (person.away_until ?? '')}
        >
          {t.save}
        </Button>
      </form>
    </li>
  );
}

function ReplyForm({
  api,
  onChange,
  reply,
  onClose,
}: Step & { reply: Reply; onClose: () => void }) {
  const [title, setTitle] = useState(reply.title);
  const [body, setBody] = useState(reply.body);
  const form = useSubmit(async () => {
    onChange(await api.saveReply(reply.id || null, { title, body }));
    onClose();
  });
  return (
    <Dialog title={reply.id ? t.edit(reply.title) : t.newReply} onClose={onClose} wide>
      <form onSubmit={form.onSubmit} className="grid grid-cols-[minmax(0,1fr)] gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.replyTitle}
          maxLength={80}
          value={title}
          autoFocus
          onChange={(e) => setTitle(e.target.value)}
          error={form.fields.title}
        />
        <TextEditor
          label={t.replyBody}
          rows={5}
          maxLength={5000}
          value={body}
          onChange={setBody}
          error={form.fields.body}
        />
        <Buttons busy={form.busy} onClose={onClose} />
      </form>
    </Dialog>
  );
}

function Buttons({ busy, onClose }: { busy: boolean; onClose: () => void }) {
  return (
    <div className="flex flex-wrap gap-3">
      <Button type="submit" disabled={busy}>
        {t.save}
      </Button>
      <Button look="plain" onClick={onClose}>
        {t.cancel}
      </Button>
    </div>
  );
}

const toggled = <T,>(list: T[], item: T, on: boolean) =>
  on ? [...list, item] : list.filter((x) => x !== item);

function AreaForm({
  api,
  setup,
  onChange,
  area,
  onClose,
}: Step & { area: Area; onClose: () => void }) {
  const [a, setA] = useState(area);
  const set = (next: Partial<Area>) => setA((now) => ({ ...now, ...next }));
  const form = useSubmit(async () => {
    const { id, ...body } = a;
    onChange(await api.saveArea(id || null, body));
    onClose();
  });
  const wrong = (name: string) =>
    Object.entries(form.fields).find(([key]) => key === name || key.startsWith(`${name}.`))?.[1];
  const people = setup.people.filter((p) => a.people.includes(p.id));
  return (
    <Dialog title={a.id ? t.editArea(area.name) : t.newArea} onClose={onClose} wide>
      <form onSubmit={form.onSubmit} className="grid grid-cols-[minmax(0,1fr)] gap-6" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.name}
          maxLength={40}
          value={a.name}
          autoFocus
          onChange={(e) => set({ name: e.target.value })}
          error={form.fields.name}
        />
        <Group title={t.people} error={wrong('people')}>
          <div className="grid gap-x-4 sm:grid-cols-2">
            {setup.people.map((p) => (
              <Check
                key={p.id}
                checked={a.people.includes(p.id)}
                onChange={(e) =>
                  set({
                    people: toggled(a.people, p.id, e.target.checked),
                    ...(a.lead_id === p.id && { lead_id: null }),
                  })
                }
              >
                {p.name}
              </Check>
            ))}
          </div>
        </Group>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <div className="grid gap-1">
            <Select
              label={t.lead}
              options={{ '': t.leadNone, ...Object.fromEntries(people.map((p) => [p.id, p.name])) }}
              value={a.lead_id ?? ''}
              onChange={(e) => set({ lead_id: e.target.value || null })}
              error={form.fields.lead_id}
            />
            <p className="text-muted">{t.leadHint}</p>
          </div>
          <Select
            label={t.share}
            options={t.shares}
            value={a.share}
            onChange={(e) => set({ share: e.target.value as Area['share'] })}
          />
        </div>
        <Group title={t.time} error={wrong('hours')}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {priorities.map((p) => (
              <Field
                key={p}
                label={t.priorities[p]}
                type="number"
                min={1}
                max={500}
                value={a.hours[p] || ''}
                onChange={(e) => set({ hours: { ...a.hours, [p]: Number(e.target.value) } })}
              />
            ))}
          </div>
          <p className="text-muted">{t.working}</p>
        </Group>
        <Group title={t.days} error={wrong('days')}>
          <div className="flex flex-wrap gap-x-5">
            {t.dayNames.map((name, i) => (
              <Check
                key={name}
                checked={a.days.includes(i + 1)}
                onChange={(e) => set({ days: toggled(a.days, i + 1, e.target.checked) })}
              >
                {name}
              </Check>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
            <Field
              label={t.opens}
              type="time"
              value={a.opens}
              onChange={(e) => set({ opens: e.target.value })}
              error={form.fields.opens}
            />
            <Field
              label={t.closes}
              type="time"
              value={a.closes}
              onChange={(e) => set({ closes: e.target.value })}
              error={form.fields.closes}
            />
          </div>
        </Group>
        {!api.platform && (
          <Group title={t.topics} error={wrong('topics')}>
            <div className="grid gap-x-4 sm:grid-cols-2">
              {(Object.keys(topics) as (keyof typeof topics)[]).map((topic) => (
                <Check
                  key={topic}
                  checked={a.topics.includes(topic)}
                  onChange={(e) => set({ topics: toggled(a.topics, topic, e.target.checked) })}
                >
                  {topics[topic]}
                </Check>
              ))}
            </div>
            <p className="text-muted">{t.topicsHint}</p>
          </Group>
        )}
        <Buttons busy={form.busy} onClose={onClose} />
      </form>
    </Dialog>
  );
}

function Group({
  title,
  error,
  children,
}: {
  title: string;
  error: string | undefined;
  children: ReactNode;
}) {
  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="mb-1 text-lg font-bold">{title}</legend>
      {children}
      {error && <p className="text-bad font-semibold">{error}</p>}
    </fieldset>
  );
}
