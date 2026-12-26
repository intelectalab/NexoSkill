import { type ReactNode, useState } from 'react';

import { ago, day, plainDay } from '../dates';
import { hrefOf } from '../router';
import { Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Select } from '../ui/Select';
import { TextEditor } from '../ui/TextEditor';
import { useSubmit } from '../ui/useSubmit';
import type { Bulk, CrmSetup, Lead, LeadsApi } from './api';
import { NextTag, soles, titleOf, underOf } from './look';
import { Form } from './Form';
import { texts, type Whose } from './texts';

const t = texts.list;
type Key = keyof typeof t.column;
const FIRST: Key[] = ['contact', 'size', 'amount', 'stage', 'next', 'source'];
const KEEP = 'nexoskill.prospectos.columnas';

function saved(): Key[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEEP) ?? '');
    if (Array.isArray(kept)) return kept.filter((k): k is Key => String(k) in t.column);
  } catch {
    // Sin nada guardado, las de siempre
  }
  return FIRST;
}

/** Todos en una tabla, para comparar y para cambiar varios a la vez. */
export function List({
  leads,
  setup,
  api,
  whose,
  onChanged,
}: {
  leads: Lead[];
  setup: CrmSetup;
  api: LeadsApi;
  whose: Whose;
  onChanged: (said: string) => void;
}) {
  const [columns, setColumns] = useState(saved);
  const [choosing, setChoosing] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [doing, setDoing] = useState<Bulk['do'] | null>(null);
  // Un cambio de filtro o de página deja fuera a quien ya no se ve
  const chosen = leads.filter((l) => picked.includes(l.id)).map((l) => l.id);
  const all = chosen.length === leads.length;
  const name = (key: Key) => (key === 'amount' ? texts.words[whose].monthly : t.column[key]);
  const usable = (Object.keys(t.column) as Key[]).filter(
    (k) => k !== 'size' || whose === 'platform',
  );
  const shown = usable.filter((k) => columns.includes(k));
  const cell = (lead: Lead, key: Key): ReactNode => {
    const stage = setup.stages.find((s) => s.id === lead.stage_id);
    switch (key) {
      case 'contact':
        return whose === 'platform' ? underOf(lead, whose) : (lead.phone ?? lead.email);
      case 'size':
        return lead.size?.toLocaleString('es-PE');
      case 'amount':
        return lead.amount && <span className="whitespace-nowrap">{soles(lead.amount)}</span>;
      case 'stage':
        return stage?.name;
      case 'next':
        return stage?.kind === 'WON' || stage?.kind === 'LOST' ? null : (
          <NextTag step={lead.next} />
        );
      case 'source':
        return texts.sources[lead.source];
      case 'owner':
        return lead.owner;
      case 'close':
        return lead.close_on && plainDay(lead.close_on);
      case 'last':
        return lead.last_at ? (
          <time dateTime={lead.last_at} title={day(lead.last_at)}>
            {ago(lead.last_at)}
          </time>
        ) : (
          t.never
        );
      case 'tags':
        return (
          <span className="flex flex-wrap gap-1">
            {lead.tags.map((tag) => (
              <Tag key={tag}>{tag}</Tag>
            ))}
          </span>
        );
    }
  };
  const pick = (lead: Lead) => (
    <label className="grid size-11 shrink-0 cursor-pointer place-items-center">
      <input
        type="checkbox"
        aria-label={t.pick(titleOf(lead, whose))}
        className="accent-brand size-5"
        checked={picked.includes(lead.id)}
        onChange={(e) =>
          setPicked(e.target.checked ? [...picked, lead.id] : picked.filter((x) => x !== lead.id))
        }
      />
    </label>
  );

  const open = (lead: Lead) => (
    <Link
      to={`${api.path}/${lead.id}`}
      className="text-brand-ink inline-flex min-h-11 min-w-0 items-center font-semibold no-underline hover:underline"
    >
      <span className="min-w-0 break-words">{titleOf(lead, whose)}</span>
    </Link>
  );
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label className="flex min-h-11 items-center gap-2 font-semibold">
          <input
            type="checkbox"
            className="accent-brand size-5"
            checked={all}
            onChange={() => setPicked(all ? [] : leads.map((l) => l.id))}
          />
          {t.all}
        </label>
        {chosen.length === 0 ? (
          <p className="text-muted">{t.help}</p>
        ) : (
          <>
            <p role="status" className="font-semibold">
              {t.picked(chosen.length)}
            </p>
            {(['owner', 'tag', 'stage', 'mail'] as const).map((what) => (
              <Button key={what} look="plain" className="px-4!" onClick={() => setDoing(what)}>
                {t[what]}
              </Button>
            ))}
            <a
              href={hrefOf(api.exportUrl({}, chosen))}
              download
              className="rounded-button border-line hover:bg-soft inline-flex min-h-12 items-center border-2 px-4 font-semibold no-underline"
            >
              {t.export}
            </a>
          </>
        )}
        <Button look="plain" className="px-4!" onClick={() => setChoosing(true)}>
          {t.columns}
        </Button>
      </div>
      <div className="border-line bg-surface overflow-x-auto rounded-2xl border max-md:hidden">
        <table className="w-full text-left" aria-label={t.label}>
          <thead>
            <tr className="border-line text-muted border-b text-[15px]">
              <th className="w-12 p-3" />
              <th className="p-3 font-semibold">
                {whose === 'platform' ? texts.words.platform.interest : texts.name}
              </th>
              {shown.map((key) => (
                <th key={key} className="p-3 font-semibold">
                  {name(key)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-line divide-y">
            {leads.map((lead) => (
              <tr key={lead.id}>
                <td className="p-0">{pick(lead)}</td>
                <th scope="row" className="px-3">
                  {open(lead)}
                </th>
                {shown.map((key) => (
                  <td key={key} className="p-3 break-words">
                    {cell(lead, key)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="grid gap-3 md:hidden">
        {leads.map((lead) => (
          <li key={lead.id} className="border-line bg-surface grid rounded-xl border p-3">
            <div className="flex items-center gap-1">
              {pick(lead)}
              {open(lead)}
            </div>
            <dl className="grid gap-1.5 pl-1">
              {shown.map((key) => {
                const value = cell(lead, key);
                return (
                  value && (
                    <div key={key} className="flex flex-wrap justify-between gap-x-3">
                      <dt className="text-muted">{name(key)}</dt>
                      <dd className="min-w-0 break-words">{value}</dd>
                    </div>
                  )
                );
              })}
            </dl>
          </li>
        ))}
      </ul>
      {choosing && (
        <Dialog title={t.columns} onClose={() => setChoosing(false)}>
          <div className="grid gap-5">
            <div className="grid sm:grid-cols-2">
              {usable.map((key) => (
                <Check
                  key={key}
                  checked={columns.includes(key)}
                  onChange={(e) => {
                    const next = e.target.checked
                      ? [...columns, key]
                      : columns.filter((k) => k !== key);
                    setColumns(next);
                    localStorage.setItem(KEEP, JSON.stringify(next));
                  }}
                >
                  {name(key)}
                </Check>
              ))}
            </div>
            <Button className="justify-self-start" onClick={() => setChoosing(false)}>
              {texts.close}
            </Button>
          </div>
        </Dialog>
      )}
      {doing && (
        <Several
          what={doing}
          ids={chosen}
          setup={setup}
          api={api}
          whose={whose}
          onDone={(done, skipped) => {
            setDoing(null);
            setPicked([]);
            onChanged(t.done(done, skipped));
          }}
          onClose={() => setDoing(null)}
        />
      )}
    </div>
  );
}

function Several({
  what,
  ids,
  setup,
  api,
  whose,
  onDone,
  onClose,
}: {
  what: Bulk['do'];
  ids: string[];
  setup: CrmSetup;
  api: LeadsApi;
  whose: Whose;
  onDone: (done: number, skipped: number) => void;
  onClose: () => void;
}) {
  const [owner, setOwner] = useState(setup.me);
  const [tag, setTag] = useState('');
  const [stage, setStage] = useState(setup.stages[0]?.id ?? '');
  const [reason, setReason] = useState('');
  const [mail, setMail] = useState({ subject: '', body: '' });
  const lost = setup.stages.find((s) => s.id === stage)?.kind === 'LOST';
  const form = useSubmit(async () => {
    const all: Record<Bulk['do'], Bulk> = {
      owner: { do: 'owner', owner_id: owner || null },
      tag: { do: 'tag', tag },
      stage: { do: 'stage', stage_id: stage, ...(lost && { lost_reason: reason }) },
      mail: { do: 'mail', ...mail },
    };
    const { done, skipped } = await api.several(ids, all[what]);
    onDone(done, skipped);
  });
  return (
    <Form
      title={what === 'mail' ? t.mailTo(ids.length) : t[what]}
      action={what === 'mail' ? texts.mail.send : texts.save}
      form={form}
      wide={what === 'mail'}
      onClose={onClose}
    >
      {what === 'owner' && (
        <Select
          label={t.column.owner}
          options={{
            '': texts.filters.nobody,
            ...Object.fromEntries(setup.people.map((p) => [p.id, p.name])),
          }}
          value={owner}
          onChange={(e) => setOwner(e.target.value)}
          error={form.fields.owner_id}
        />
      )}
      {what === 'tag' && (
        <Field
          label={texts.filters.tag}
          maxLength={30}
          value={tag}
          autoFocus
          onChange={(e) => setTag(e.target.value)}
          error={form.fields.tag}
        />
      )}
      {what === 'stage' && (
        <>
          <Select
            label={t.column.stage}
            options={Object.fromEntries(setup.stages.map((s) => [s.id, s.name]))}
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            error={form.fields.stage_id}
          />
          {lost && (
            <Field
              label={texts.lost.title}
              hint={texts.words[whose].lostHint}
              maxLength={200}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              error={form.fields.lost_reason}
            />
          )}
        </>
      )}
      {what === 'mail' && (
        <>
          <p className="text-muted">{t.mailAbout}</p>
          <Field
            label={texts.mail.subject}
            maxLength={150}
            value={mail.subject}
            autoFocus
            onChange={(e) => setMail({ ...mail, subject: e.target.value })}
            error={form.fields.subject}
          />
          <TextEditor
            label={texts.mail.body}
            rows={6}
            maxLength={4000}
            value={mail.body}
            onChange={(body) => setMail((now) => ({ ...now, body }))}
            error={form.fields.body}
          />
        </>
      )}
    </Form>
  );
}
