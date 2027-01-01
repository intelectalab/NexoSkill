import { type ReactNode, useState } from 'react';

import { ago, day, plainDay } from '../dates';
import { hrefOf } from '../router';
import { Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { Columns } from '../ui/Columns';
import { type Column, DataTable } from '../ui/DataTable';
import { ownColumn, ownColumnId, useColumns } from '../ui/useColumns';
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
const FIRST: string[] = ['contact', 'size', 'amount', 'stage', 'next', 'source'];
/** Por cuáles ordena el servidor. */
const SORTS = ['size', 'amount', 'stage', 'next', 'source', 'close', 'last'];
const KEEP = 'nexoskill.prospectos.columnas';

/** Todos en una tabla, para comparar y para cambiar varios a la vez. */
export function List({
  leads,
  setup,
  api,
  whose,
  sort,
  onSort,
  onChanged,
}: {
  leads: Lead[];
  setup: CrmSetup;
  api: LeadsApi;
  whose: Whose;
  sort: { by: string; down: boolean };
  onSort: (next: { by: string; down: boolean }) => void;
  onChanged: (said: string) => void;
}) {
  const [columns, setColumns] = useColumns(KEEP, FIRST);
  const [picked, setPicked] = useState<string[]>([]);
  const [doing, setDoing] = useState<Bulk['do'] | null>(null);
  // Un cambio de filtro o de página deja fuera a quien ya no se ve
  const chosen = leads.filter((l) => picked.includes(l.id)).map((l) => l.id);
  const all = chosen.length === leads.length;
  const fields = setup.fields ?? [];
  const options: [string, string][] = [
    ...(Object.keys(t.column) as Key[])
      .filter((k) => k !== (whose === 'platform' ? 'company' : 'size'))
      .map((k): [string, string] => [k, k === 'amount' ? texts.words[whose].monthly : t.column[k]]),
    ...fields.map((f): [string, string] => [ownColumn(f.id), f.name]),
  ];
  const cell = (lead: Lead, column: string): ReactNode => {
    const own = ownColumnId(column);
    if (own !== null) {
      const value = lead.own?.[own];
      return value && fields.find((f) => f.id === own)?.kind === 'DATE' ? plainDay(value) : value;
    }
    const key = column as Key;
    const stage = setup.stages.find((s) => s.id === lead.stage_id);
    switch (key) {
      case 'contact':
        return whose === 'platform' ? underOf(lead, whose) : (lead.phone ?? lead.email);
      case 'company':
        return lead.company;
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
        <Columns options={options} chosen={columns} onChange={setColumns} />
      </div>
      <DataTable
        label={t.label}
        rows={leads}
        columns={[
          {
            key: 'name',
            name: whose === 'platform' ? texts.words.platform.interest : texts.name,
            sorts: whose !== 'platform',
            cell: (lead) => (
              <span className="-my-2 -ml-3 flex items-center">
                {pick(lead)}
                {open(lead)}
              </span>
            ),
          },
          ...options.map(([key, name]): Column<Lead> => ({
            key,
            name,
            sorts: SORTS.includes(key),
            amount: key === 'amount' || key === 'size',
            phone: key === 'amount' || key === 'stage',
            cell: (lead) => cell(lead, key) ?? null,
          })),
        ]}
        chosen={columns}
        sort={sort}
        onSort={onSort}
        titleOf={(lead) => titleOf(lead, whose)}
      />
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
