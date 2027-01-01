import { CalendarClock, type LucideIcon, Wallet } from 'lucide-react';
import { useState } from 'react';

import { plainDay } from '../dates';
import { Tag } from '../participation/common';
import { useOpening } from '../router';
import { Pager, Tabs } from '../support/Tabs';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Cancel } from '../ui/Cancel';
import { type Column, DataTable } from '../ui/DataTable';
import { Dialog } from '../ui/Dialog';
import { Empty } from '../ui/Empty';
import { Field } from '../ui/Field';
import { ListBar } from '../ui/ListBar';
import { texts as listTexts } from '../ui/listTexts';
import { Loaded } from '../ui/Loaded';
import { MoreFilters } from '../ui/MoreFilters';
import { Notice } from '../ui/Notice';
import { PageActions } from '../ui/PageTitle';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useColumns } from '../ui/useColumns';
import { useKeptFilters } from '../ui/useKeptFilters';
import { useLater } from '../ui/useLater';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { wantedOf } from '../ui/wantedOf';
import { type Filter, type Method, money, nameOf, type SaleOrder, sales } from './api';
import { texts as moduleTexts } from './moduleTexts';
import { Register, type SaleStart } from './Register';
import { byHandHere, methods, receipts, texts as t } from './texts';

const l = t.list;

type Action = 'confirm' | 'reject' | 'annul';

/** Lo que se pagó en esa operación: puede cubrir varias cuotas. */
const totalOf = (order: SaleOrder) => order.together?.total ?? order.total;

const NONE = { method: '', course: '', on: '', from: '', to: '', min: '', max: '', by: '' };
const UNSORTED = { by: '', down: false };
const FIRST = ['course', 'concept', 'amount', 'method', 'date', 'status'];

/** Las ventas y sus pagos, en una tabla que se busca, se filtra, se ordena y se descarga. */
export function Orders() {
  const say = useSay();
  const [status, setStatus] = useState<Filter>('REVIEW');
  const [q, setQ] = useState('');
  const [filters, setFilters] = useKeptFilters('/ventas', NONE);
  const [sort, setSort] = useState(UNSORTED);
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [asking, setAsking] = useState<{ order: SaleOrder; action: Action } | null>(null);
  const [registering, setRegistering] = useState<SaleStart | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [chosen, setChosen] = useColumns('nexoskill.ventas.columnas', FIRST);
  const [options] = useLoad((signal) => sales.filters(signal), String(version));

  const paid = status === 'PAID';
  const typed = useLater(JSON.stringify([q, filters.min, filters.max]));
  const [search = '', min = '', max = ''] = JSON.parse(typed) as string[];
  // Lo que no se pagó no tiene medio, y solo lo pagado tiene día de cobro
  const used = {
    ...filters,
    min,
    max,
    method: status === 'PENDING' ? '' : filters.method,
    on: paid ? filters.on : '',
  };
  const { method, course, on, ...hidden } = used;
  const narrowed =
    search.trim() !== '' || [method, course, ...Object.values(hidden)].some((v) => v !== '');
  const byCreation = !paid || on === 'CREATED';
  const wanted = wantedOf({ status, q: search, ...used, sort: sort.by, down: sort.down });
  const [shown, error] = useLoad(
    (signal) =>
      sales.list(wantedOf({ page: String(page) }) + `&${wanted}`, signal).then((p) => {
        // Se confirmó la última de esta página: no se queda en una vacía
        if (p.data.length === 0 && page > 1) setPage(p.meta.pages);
        return { ...p, status, narrowed, byCreation };
      }),
    [wanted, page, version].join('|'),
  );
  const again = () => setVersion((n) => n + 1);
  const set = (change: Partial<typeof NONE>) => {
    setFilters({ ...filters, ...change });
    setPage(1);
  };
  // Desde un curso llega qué se vende y a quién
  useOpening(true, (what) =>
    setRegistering(
      typeof what === 'string' && what.startsWith('{') ? (JSON.parse(what) as SaleStart) : {},
    ),
  );
  const columns = columnsOf(byCreation);
  const act = (order: SaleOrder) => (
    <Actions order={order} onAsk={(action) => setAsking({ order, action })} />
  );

  return (
    <>
      {shown && (
        <div className="flex flex-wrap gap-3">
          {shown.narrowed && shown.sum ? (
            <Total icon={Wallet} label={l.totals[shown.status]} amount={shown.sum.total}>
              {`${t.monthCount(shown.sum.count)}${shown.status === 'PAID' ? `, ${shown.byCreation ? l.byCreation : l.byPayment}` : ''}`}
            </Total>
          ) : (
            <>
              <Total icon={Wallet} label={t.month} amount={shown.month.total}>
                {t.monthCount(shown.month.count)}
              </Total>
              {shown.late.count > 0 && (
                <Total icon={CalendarClock} label={t.late} amount={shown.late.total}>
                  {t.lateCount(shown.late.count)}
                </Total>
              )}
            </>
          )}
        </div>
      )}
      <PageActions>
        <Button onClick={() => setRegistering({})}>{t.register}</Button>
      </PageActions>
      <p role="status" className={done ? 'text-ok font-semibold' : 'sr-only'}>
        {done}
      </p>
      <Tabs
        label={t.filter}
        options={t.filters}
        value={status}
        count={shown?.waiting}
        onChange={(next) => {
          setStatus(next);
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
        {status !== 'PENDING' && (
          <Select
            label={t.method}
            options={{ '': l.anyMethod, ...methodsFor(filters.method) }}
            value={filters.method}
            onChange={(e) => set({ method: e.target.value })}
          />
        )}
        <Select
          label={l.columns.course}
          options={{
            '': l.anyCourse,
            ...Object.fromEntries((options?.courses ?? []).map((c) => [c.id, c.title])),
          }}
          value={filters.course}
          onChange={(e) => set({ course: e.target.value })}
        />
      </div>
      <MoreFilters used={Object.values(hidden).some((v) => v !== '') || on !== ''}>
        {paid && (
          <Select
            label={l.on}
            options={l.ons}
            value={filters.on}
            onChange={(e) => set({ on: e.target.value })}
          />
        )}
        <Field
          label={byCreation ? l.created.from : l.paid.from}
          type="date"
          value={filters.from}
          max={filters.to || undefined}
          onChange={(e) => set({ from: e.target.value })}
        />
        <Field
          label={byCreation ? l.created.to : l.paid.to}
          type="date"
          value={filters.to}
          min={filters.from || undefined}
          onChange={(e) => set({ to: e.target.value })}
        />
        <Field
          label={l.min}
          type="number"
          min={0}
          step="0.01"
          value={filters.min}
          onChange={(e) => set({ min: e.target.value })}
        />
        <Field
          label={l.max}
          type="number"
          min={0}
          step="0.01"
          value={filters.max}
          onChange={(e) => set({ max: e.target.value })}
        />
        <Select
          label={l.by}
          options={{
            '': l.anybody,
            ...Object.fromEntries((options?.people ?? []).map((p) => [p.id, p.name])),
          }}
          value={filters.by}
          onChange={(e) => set({ by: e.target.value })}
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
          options: columns.filter((c) => c.key !== 'who').map((c) => [c.key, c.name]),
          chosen,
          onChange: setChosen,
        }}
        excel={shown && shown.meta.total > 0 ? `/api/v1/sales/export?${wanted}` : null}
      >
        {shown &&
          shown.meta.total > 0 &&
          listTexts.count(shown.meta.total, l.one, l.many) +
            (shown.sum ? ` · ${money(shown.sum.total)}` : '')}
      </ListBar>
      <Loaded value={shown} error={error}>
        {({ data, meta, status: of, narrowed: filtered }) => (
          <>
            {data.length === 0 ? (
              <Empty>{filtered ? t.noMatch : t.empty[of]}</Empty>
            ) : (
              <DataTable
                label={l.label}
                rows={data}
                columns={columns}
                chosen={chosen}
                sort={sort}
                onSort={(next) => {
                  setSort(next);
                  setPage(1);
                }}
                titleOf={titleOf}
                {...(of !== 'CANCELLED' && { actions: act })}
              />
            )}
            <Pager page={page} pages={meta.pages} onChange={setPage} />
          </>
        )}
      </Loaded>
      {asking && (
        <Ask
          {...asking}
          onDone={() => {
            setAsking(null);
            setDone(null);
            again();
          }}
          onClose={() => setAsking(null)}
        />
      )}
      {registering && (
        <Register
          start={registering}
          onDone={(order) => {
            setRegistering(null);
            setDone(say(t.registered(order.who, nameOf(order))));
            again();
          }}
          onClose={() => setRegistering(null)}
        />
      )}
    </>
  );
}

/** Los medios de este país, y el que ya estaba elegido. */
const methodsFor = (now: string): Record<string, string> => ({
  ...byHandHere(),
  ONLINE: methods.ONLINE,
  ...(now === '' ? {} : { [now]: methods[now as Method] }),
});

const titleOf = (order: SaleOrder) => `${order.who}, ${t.number(order.number).toLowerCase()}`;

/** «10 dic 2026, 10:00 a. m.»: en una columna, la fecha larga ocupa tres renglones. */
const short = (at: string) =>
  new Date(at).toLocaleString('es-PE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

/** Todo lo que se sabe de una venta, repartido en columnas. */
const columnsOf = (byCreation: boolean): Column<SaleOrder>[] => [
  {
    key: 'who',
    name: l.columns.who,
    sorts: true,
    cell: (o) => (
      <>
        <span className="block font-semibold">{o.who}</span>
        <span className="text-muted block text-[0.9375rem]">{t.number(o.number)}</span>
      </>
    ),
  },
  {
    key: 'course',
    name: l.columns.course,
    sorts: true,
    cell: (o) => (
      <>
        {nameOf(o)}
        {o.bundle && (
          <span className="text-muted block text-[0.9375rem]">
            {t.includes(o.items.map((i) => i.title).join(', '))}
          </span>
        )}
      </>
    ),
  },
  { key: 'concept', name: l.columns.concept, cell: (o) => <Concept order={o} /> },
  {
    key: 'amount',
    name: l.columns.amount,
    sorts: true,
    amount: true,
    phone: true,
    cell: (o) => (
      <span className="font-semibold whitespace-nowrap">{money(o.amount ?? totalOf(o))}</span>
    ),
  },
  {
    key: 'method',
    name: t.method,
    sorts: true,
    cell: (o) =>
      (o.method !== null || o.receipt) && (
        <>
          {o.method && t.operation(methods[o.method], o.reference)}
          {o.receipt &&
            (o.receipt.url ? (
              <a
                href={o.receipt.url}
                target="_blank"
                rel="noopener"
                className="text-brand-ink flex min-h-11 items-center font-semibold"
              >
                {receipts.see}
              </a>
            ) : (
              <span className="text-muted block">{receipts.waits}</span>
            ))}
        </>
      ),
  },
  {
    key: 'date',
    name: byCreation ? l.columns.created : l.columns.paid,
    sorts: true,
    cell: (o) => (
      <>
        {short(byCreation ? o.at : (o.paid_at ?? o.at))}
        {byCreation && o.paid_at && (
          <span className="text-muted block text-[0.9375rem]">{l.paidOn(short(o.paid_at))}</span>
        )}
      </>
    ),
  },
  {
    key: 'status',
    name: l.columns.status,
    phone: true,
    cell: (o) => (
      <Tag
        ok={o.status === 'PAID'}
        warn={o.status === 'REVIEW' || o.checking}
        bad={o.late && !o.checking}
      >
        {o.checking ? t.checking : o.late ? t.expired : t.status[o.status]}
      </Tag>
    ),
  },
  { key: 'by', name: l.by, cell: (o) => o.by ?? null },
];

/** Qué se paga: todo, un mes o una cuota, qué abre y lo que haga falta saber de ella. */
function Concept({ order }: { order: SaleOrder }) {
  const due =
    order.status !== 'PENDING'
      ? ''
      : order.due_on
        ? `, ${t.due(plainDay(order.due_on), order.late)}`
        : order.parts > 1
          ? `, ${moduleTexts.dues.noDay.toLowerCase()}`
          : '';
  const small = 'text-muted block text-[0.9375rem]';
  return (
    <>
      {order.parts > 1
        ? moduleTexts.orderPart(order)
        : order.subscription_id
          ? t.monthOfPlan
          : l.whole}
      {due}
      {order.together && (
        <span className="block">
          {moduleTexts.pay.together(order.together.parts)}
          {order.status === 'PAID' && `: ${money(order.together.total)}`}
        </span>
      )}
      {order.opens.length > 0 && <span className={small}>{moduleTexts.opens(order.opens)}</span>}
      {order.coupon && Number(order.discount) > 0 && (
        <span className={small}>{t.discount(order.coupon, money(order.discount))}</span>
      )}
      {order.reason && <span className="block">{t.reason(order.reason)}</span>}
      {order.checking && (
        <span className="block">{t.checkingHelp(t.gatewayPlace(order.gateway))}</span>
      )}
    </>
  );
}

function Total({
  icon: Icon,
  label,
  amount,
  children,
}: {
  icon: LucideIcon;
  label: string;
  amount: string;
  children: string;
}) {
  return (
    <p className="border-line bg-surface grid flex-1 grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 rounded-2xl border p-4 sm:min-w-60 sm:flex-none">
      <span className="text-muted text-[0.9375rem] font-medium">{label}</span>
      <span
        aria-hidden="true"
        className="bg-soft text-brand-ink row-span-2 grid size-9 place-items-center rounded-lg"
      >
        <Icon className="size-5" strokeWidth={1.9} />
      </span>
      <span className="text-[1.8125rem] leading-tight font-bold whitespace-nowrap tabular-nums">
        {money(amount)}
      </span>
      <span className="text-muted text-[0.9375rem]">{children}</span>
    </p>
  );
}

function Actions({ order, onAsk }: { order: SaleOrder; onAsk: (action: Action) => void }) {
  const { status } = order;
  const name = titleOf(order);
  return (
    <>
      {status !== 'PAID' && (
        <Button
          className="px-3! whitespace-nowrap"
          aria-label={`${t.confirm}: ${name}`}
          onClick={() => onAsk('confirm')}
        >
          {t.confirm}
        </Button>
      )}
      {status === 'REVIEW' ? (
        <Button
          look="plain"
          className="px-3! whitespace-nowrap"
          aria-label={`${t.reject}: ${name}`}
          onClick={() => onAsk('reject')}
        >
          {t.reject}
        </Button>
      ) : (
        <Button
          look="plain"
          className="px-3! whitespace-nowrap"
          aria-label={`${t.annul}: ${name}`}
          onClick={() => onAsk('annul')}
        >
          {t.annul}
        </Button>
      )}
    </>
  );
}

/** Antes de confirmar un pago, decir que no llegó o anular. */
function Ask({
  order,
  action,
  onDone,
  onClose,
}: {
  order: SaleOrder;
  action: Action;
  onDone: () => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [method, setMethod] = useState('');
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const plan = order.subscription_id !== null;
  const reported = order.status === 'REVIEW' && order.method !== null ? order.method : null;
  const form = useSubmit(async () => {
    if (action === 'confirm')
      await sales.confirm(order.id, reported ? null : { method, reference });
    else await sales[action](order.id, reason);
    onDone();
  });
  const [title, detail, yes] = {
    confirm: [
      t.confirmTitle,
      reported
        ? t.confirmReported(
            order.who,
            money(totalOf(order)),
            t.operation(methods[reported], order.reference),
          )
        : (plan ? t.plan : t).confirmAsk(order.who, money(order.total)),
      reported ? t.confirmYes : t.confirmPay,
    ],
    reject: [t.rejectTitle, t.rejectDetail(order.who), t.rejectYes],
    annul: [
      t.annulTitle(order.number),
      [
        order.parts > 1 ? t.annulPlan : '',
        order.status !== 'PAID'
          ? (plan ? t.plan : t).annulOpen
          : plan
            ? t.plan.annulPaid
            : order.method === 'ONLINE'
              ? t.annulOnline(t.gatewayPlace(order.gateway))
              : t.annulPaid,
      ]
        .filter(Boolean)
        .join(' '),
      t.annulYes,
    ],
  }[action] as [string, string, string];
  // Con el pago ya avisado no hay campo donde mostrar que el número está repetido
  const problem =
    form.message ??
    form.fields.order ??
    form.fields.plan ??
    (reported ? form.fields.reference : undefined);
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        <p className="break-words">{say(detail)}</p>
        {problem && <Notice>{problem}</Notice>}
        {action !== 'confirm' && (
          <TextArea
            label={t.why}
            rows={3}
            maxLength={300}
            value={reason}
            error={form.fields.reason}
            onChange={(e) => setReason(e.target.value)}
          />
        )}
        {action === 'confirm' && !reported && (
          <>
            <Select
              label={t.method}
              options={{ '': t.chooseMethod, ...byHandHere() }}
              value={method}
              error={form.fields.method}
              onChange={(e) => setMethod(e.target.value)}
            />
            <Field
              label={t.reference}
              value={reference}
              maxLength={40}
              autoComplete="off"
              error={form.fields.reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {yes}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
