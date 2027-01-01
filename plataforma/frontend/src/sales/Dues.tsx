import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { briefDay, day, dayOf } from '../dates';
import { Tag } from '../participation/common';
import { useMay } from '../permissions';
import { Pager, Tabs } from '../support/Tabs';
import { Button } from '../ui/Button';
import { type Column, DataTable } from '../ui/DataTable';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { ListBar } from '../ui/ListBar';
import { texts as listTexts } from '../ui/listTexts';
import { Loaded } from '../ui/Loaded';
import { MoreFilters } from '../ui/MoreFilters';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useColumns } from '../ui/useColumns';
import { useKeptFilters } from '../ui/useKeptFilters';
import { useLater } from '../ui/useLater';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { wantedOf } from '../ui/wantedOf';
import { type Due, type DueFilter, money, sales } from './api';
import { texts } from './moduleTexts';
import { byHandHere, texts as common } from './texts';

const t = texts.dues;

type Asking = { due: Due; what: 'pay' | 'change' };

const partOf = (due: Due) =>
  due.kind === 'COMPANY'
    ? texts.company.charge(due.part, due.parts)
    : texts.orderPart({ kind: due.kind, part: due.part, parts: due.parts });

const NONE = { course: '', who: '', from: '', to: '', min: '', max: '' };
const UNSORTED = { by: '', down: false };

/** Las cuotas por cobrar: las de cada persona y las de cada empresa. */
export function Dues({ people }: { people: string }) {
  const [show, setShow] = useState<DueFilter>('LATE');
  const [q, setQ] = useState('');
  const [filters, setFilters] = useKeptFilters('/ventas/cuotas', NONE);
  const [sort, setSort] = useState(UNSORTED);
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const reads = useMay('reports.view');
  const columns = columnsOf(reads ? people : null);
  const [chosen, setChosen] = useColumns(
    'nexoskill.cuotas.columnas',
    columns.map((c) => c.key),
  );
  const [options] = useLoad((signal) => sales.filters(signal), 'filters');
  const typed = useLater(JSON.stringify([q, filters.min, filters.max]));
  const [search = '', min = '', max = ''] = JSON.parse(typed) as string[];
  const used = { ...filters, min, max };
  const { course, ...hidden } = used;
  const more = Object.values(hidden).some((v) => v !== '');
  const narrowed = search.trim() !== '' || course !== '' || more;
  const wanted = wantedOf({ show, q: search, ...used, sort: sort.by, down: sort.down });
  const [shown, error] = useLoad(
    (signal) =>
      sales.dues(`${wantedOf({ page: String(page) })}&${wanted}`, signal).then((p) => {
        // Se cobró la última de esta página: no se queda en una vacía
        if (p.data.length === 0 && page > 1) setPage(p.meta.pages);
        return { ...p, show, narrowed };
      }),
    [wanted, page, version].join('|'),
  );
  const again = () => setVersion((n) => n + 1);
  const set = (change: Partial<typeof NONE>) => {
    setFilters({ ...filters, ...change });
    setPage(1);
  };

  return (
    <>
      {shown && (
        <dl className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
          <Figure name={t.late} value={money(shown.numbers.late)} />
          <Figure name={t.due} value={money(shown.numbers.due)} />
          <Figure name={t.owing} value={String(shown.numbers.owing)} />
        </dl>
      )}
      <p role="status" className={done ? 'text-ok font-semibold' : 'sr-only'}>
        {done}
      </p>
      <Tabs
        label={t.filter}
        options={t.filters}
        value={show}
        count={undefined}
        onChange={(next) => {
          setShow(next);
          setPage(1);
        }}
      />
      <div className="tools">
        <Field
          label={t.search}
          type="search"
          value={q}
          maxLength={100}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <Select
          label={t.columns[1] ?? ''}
          options={{
            '': common.list.anyCourse,
            ...Object.fromEntries((options?.courses ?? []).map((c) => [c.id, c.title])),
          }}
          value={filters.course}
          onChange={(e) => set({ course: e.target.value })}
        />
      </div>
      <MoreFilters used={more}>
        <Select
          label={t.who}
          options={t.whos}
          value={filters.who}
          onChange={(e) => set({ who: e.target.value })}
        />
        <Field
          label={t.from}
          type="date"
          value={filters.from}
          max={filters.to || undefined}
          onChange={(e) => set({ from: e.target.value })}
        />
        <Field
          label={t.to}
          type="date"
          value={filters.to}
          min={filters.from || undefined}
          onChange={(e) => set({ to: e.target.value })}
        />
        <Field
          label={t.min}
          type="number"
          min={0}
          step="0.01"
          value={filters.min}
          onChange={(e) => set({ min: e.target.value })}
        />
        <Field
          label={t.max}
          type="number"
          min={0}
          step="0.01"
          value={filters.max}
          onChange={(e) => set({ max: e.target.value })}
        />
      </MoreFilters>
      <ListBar
        narrowed={narrowed || sort.by !== ''}
        onClear={() => {
          setQ('');
          setSort(UNSORTED);
          set(NONE);
        }}
        columns={{
          options: columns.slice(1).map((c) => [c.key, c.name]),
          chosen,
          onChange: setChosen,
        }}
        excel={shown && shown.meta.total > 0 ? `/api/v1/sales/receivables/export?${wanted}` : null}
      >
        {shown &&
          shown.meta.total > 0 &&
          listTexts.count(shown.meta.total, t.one, t.many) +
            (shown.sum ? ` · ${money(shown.sum.total)}` : '')}
      </ListBar>
      <Loaded value={shown} error={error}>
        {({ data, meta, rule, show: of, narrowed: filtered }) => (
          <>
            {data.length === 0 ? (
              <Empty>{filtered ? t.noMatch : t.empty[of]}</Empty>
            ) : (
              <DataTable
                label={t.label}
                rows={data}
                columns={columns}
                chosen={chosen}
                sort={sort}
                onSort={(next) => {
                  setSort(next);
                  setPage(1);
                }}
                titleOf={(due) => `${due.who}, ${partOf(due)}`}
                actions={(due) => <Actions due={due} onAsk={setAsking} onDone={again} />}
              />
            )}
            <Pager page={page} pages={meta.pages} onChange={setPage} />
            <p className="text-muted max-w-prose">
              {t.rules[rule]} {t.ruleModules}
            </p>
          </>
        )}
      </Loaded>
      {asking && (
        <Ask
          {...asking}
          onDone={(said) => {
            setAsking(null);
            setDone(said);
            again();
          }}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  );
}

/** `people`: dónde está la ficha de cada persona; nulo si quien mira no la puede abrir. */
const columnsOf = (people: string | null): Column<Due>[] => [
  {
    key: 'who',
    name: t.columns[0] ?? '',
    sorts: true,
    cell: (due) => (
      <span className="font-bold">
        {due.student_id && people !== null ? (
          <Link to={`${people}/${due.student_id}`} className="text-brand-ink underline">
            {due.who}
          </Link>
        ) : (
          due.who
        )}
        {due.company && (
          <span className="text-muted block text-[0.9375rem] font-normal">{t.company}</span>
        )}
      </span>
    ),
  },
  { key: 'title', name: t.columns[1] ?? '', sorts: true, cell: (due) => due.title },
  {
    key: 'part',
    name: t.columns[2] ?? '',
    sorts: true,
    cell: (due) => <span className="whitespace-nowrap">{partOf(due)}</span>,
  },
  {
    key: 'total',
    name: t.columns[3] ?? '',
    sorts: true,
    amount: true,
    phone: true,
    cell: (due) => <span className="font-semibold whitespace-nowrap">{money(due.total)}</span>,
  },
  {
    key: 'due_on',
    name: t.columns[4] ?? '',
    sorts: true,
    cell: (due) => (
      <span className="whitespace-nowrap">
        {due.due_on === null ? t.noDay : briefDay(due.due_on)}
      </span>
    ),
  },
  {
    key: 'status',
    name: t.columns[5] ?? '',
    phone: true,
    cell: (due) => (
      <Tag ok={due.status === 'PAID'} warn={due.status === 'REVIEW'} bad={due.late_days > 0}>
        {due.late_days > 0
          ? t.lateDays(due.late_days)
          : due.status === 'PAID' && due.paid_at
            ? t.paidOn(day(due.paid_at))
            : t.states[due.status]}
      </Tag>
    ),
  },
];

function Figure({ name, value }: { name: string; value: string }) {
  return (
    <div className="border-line bg-surface grid gap-1.5 rounded-2xl border p-4 max-sm:last:col-span-2 sm:min-w-48">
      <dt className="text-muted text-[0.9375rem] font-medium">{name}</dt>
      <dd className="text-2xl leading-tight font-bold tabular-nums sm:text-[1.8125rem]">{value}</dd>
    </div>
  );
}

function Actions({
  due,
  onAsk,
  onDone,
}: {
  due: Due;
  onAsk: (asking: Asking) => void;
  onDone: () => void;
}) {
  const remind = useSubmit(async () => {
    await sales.remind(due.id);
    onDone();
  });
  const { status, who } = due;
  const problem = remind.message ?? remind.fields.due ?? remind.fields.order;
  return (
    <>
      {status === 'PENDING' && (
        <>
          <Button
            look="plain"
            className="px-3! whitespace-nowrap"
            aria-label={`${t.pay}: ${who}, ${partOf(due)}`}
            onClick={() => onAsk({ due, what: 'pay' })}
          >
            {t.pay}
          </Button>
          <Button
            look="plain"
            className="px-3! whitespace-nowrap"
            disabled={remind.busy || due.reminded || due.due_on === null}
            aria-label={`${due.reminded ? t.reminded : t.remind}: ${who}, ${partOf(due)}`}
            onClick={remind.run}
          >
            {due.reminded ? t.reminded : t.remind}
          </Button>
        </>
      )}
      {status === 'REVIEW' ? (
        <Link
          to="/ventas"
          className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
        >
          {t.seen}
        </Link>
      ) : (
        (status === 'PENDING' || due.can_drop) && (
          <Button
            look="plain"
            className="px-3! whitespace-nowrap"
            aria-label={`${status === 'PAID' ? t.dropPaid : t.change}: ${who}, ${partOf(due)}`}
            onClick={() => onAsk({ due, what: 'change' })}
          >
            {status === 'PAID' ? t.dropPaid : t.change}
          </Button>
        )
      )}
      {problem && <span className="text-bad w-full font-semibold">{problem}</span>}
    </>
  );
}

/** Registrar un pago, darle otra fecha a una cuota o anularla. */
function Ask({
  due,
  what,
  onDone,
  onClose,
}: Asking & { onDone: (said: string | null) => void; onClose: () => void }) {
  const [method, setMethod] = useState('');
  const [reference, setReference] = useState('');
  const paid = due.status === 'PAID';
  const [change, setChange] = useState<'move' | 'drop'>(paid ? 'drop' : 'move');
  const [dueOn, setDueOn] = useState('');
  const [reason, setReason] = useState('');
  const form = useSubmit(async () => {
    if (what === 'pay') await sales.collect(due.id, { method, reference });
    else if (change === 'move') await sales.move(due.id, { due_on: dueOn, reason });
    else await sales.drop(due.id, reason);
    onDone(what === 'pay' ? t.paid(due.who) : null);
  });
  const problem = form.message ?? form.fields.order ?? form.fields.due;
  return (
    <Dialog
      title={what === 'pay' ? t.pay : paid ? t.dropPaid : t.changeTitle(due.who)}
      onClose={onClose}
    >
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        <p className="text-muted break-words">
          {due.title}, {partOf(due)}
        </p>
        {problem && <Notice>{problem}</Notice>}
        {what === 'pay' ? (
          <>
            <p className="break-words">{t.payDetail(due.who, money(due.total))}</p>
            <Select
              label={common.method}
              options={{ '': common.chooseMethod, ...byHandHere() }}
              value={method}
              error={form.fields.method}
              onChange={(e) => setMethod(e.target.value)}
            />
            <Field
              label={common.reference}
              value={reference}
              maxLength={40}
              autoComplete="off"
              error={form.fields.reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </>
        ) : (
          <>
            {!paid && due.can_drop && (
              <Select
                label={t.what}
                options={t.whats}
                value={change}
                onChange={(e) => setChange(e.target.value as 'move' | 'drop')}
              />
            )}
            {change === 'move' ? (
              <Field
                label={t.newDay}
                type="date"
                min={dayOf()}
                value={dueOn}
                error={form.fields.due_on}
                onChange={(e) => setDueOn(e.target.value)}
              />
            ) : (
              <p>{paid ? t.dropPaidDetail : t.dropDetail}</p>
            )}
            <TextArea
              label={common.why}
              rows={3}
              maxLength={300}
              value={reason}
              error={form.fields.reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {what === 'pay' ? t.pay : paid ? t.dropPaid : t.save}
          </Button>
          <Cancel onClose={onClose}>{common.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
