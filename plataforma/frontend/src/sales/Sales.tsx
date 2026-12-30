import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { CalendarClock, type LucideIcon, Wallet } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';

import { PageActions, PageTitle } from '../ui/PageTitle';
import { plainDay, when } from '../dates';
import { institutionLeads } from '../leads/api';
import { Leads } from '../leads/Leads';
import { card, Tag } from '../participation/common';
import { useOpening } from '../router';
import { Pager, Tabs } from '../support/Tabs';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Filter, money, nameOf, type SaleOrder, sales } from './api';
import { Companies } from './Companies';
import { Dues } from './Dues';
import { Monthly } from './Monthly';
import { texts as moduleTexts } from './moduleTexts';
import { Plans } from './Plans';
import { Prices } from './Prices';
import { Bundles, Coupons } from './Products';
import { Register, type SaleStart } from './Register';
import { byHandHere, methods, receipts, texts as t } from './texts';

/** `people`: dónde está la ficha de cada persona. */
const parts: Record<string, (props: { people: string }) => ReactNode> = {
  cuotas: Dues,
  mensualidades: Monthly,
  precios: Prices,
  paquetes: Bundles,
  planes: Plans,
  cupones: Coupons,
  empresas: Companies,
  prospectos: () => <Leads api={institutionLeads} whose="institution" title={null} />,
};

/** Cada parte es una entrada del menú: el título es el de esa entrada. */
export function Sales({
  part,
  title,
  people,
}: {
  part: string | undefined;
  title: string;
  people: string;
}) {
  const Page = parts[part ?? ''] ?? Orders;
  return (
    <section className="grid gap-6">
      <PageTitle>{title}</PageTitle>
      <Page people={people} />
    </section>
  );
}

type Action = 'confirm' | 'reject' | 'annul';

/** Lo que se pagó en esa operación: puede cubrir varias cuotas. */
const totalOf = (order: SaleOrder) => order.together?.total ?? order.total;

function Orders() {
  const say = useSay();
  const [status, setStatus] = useState<Filter>('REVIEW');
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [asking, setAsking] = useState<{ order: SaleOrder; action: Action } | null>(null);
  const [registering, setRegistering] = useState<SaleStart | null>(null);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (typed.trim() === query) return;
      setQuery(typed.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [typed, query]);
  const [shown, error] = useLoad(
    (signal) => sales.list(status, query, page, signal).then((p) => ({ ...p, status, query })),
    [status, query, page, version].join('|'),
  );
  const again = () => setVersion((n) => n + 1);
  // Desde un curso llega qué se vende y a quién
  useOpening(true, (what) =>
    setRegistering(
      typeof what === 'string' && what.startsWith('{') ? (JSON.parse(what) as SaleStart) : {},
    ),
  );

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        {shown && (
          <div className="flex flex-wrap gap-3 max-sm:w-full">
            <Total icon={Wallet} label={t.month} amount={shown.month.total}>
              {t.monthCount(shown.month.count)}
            </Total>
            {shown.late.count > 0 && (
              <Total icon={CalendarClock} label={t.late} amount={shown.late.total}>
                {t.lateCount(shown.late.count)}
              </Total>
            )}
          </div>
        )}
      </div>
      <PageActions>
        <Button onClick={() => setRegistering({})}>{t.register}</Button>
      </PageActions>
      <p role="status" className={done ? 'text-ok font-semibold' : 'sr-only'}>
        {done}
      </p>
      <div className="tools">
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
        <div>
          <Field
            label={t.search}
            type="search"
            value={typed}
            maxLength={100}
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
      </div>
      <Loaded value={shown} error={error}>
        {({ data, meta, status: of, query: searched }) => (
          <>
            {data.length === 0 ? (
              <Empty>{searched ? t.noMatch : t.empty[of]}</Empty>
            ) : (
              <ul className="grid items-start gap-4 xl:grid-cols-2">
                {data.map((order) => (
                  <li key={order.id} className={card}>
                    <Row order={order} onAsk={(action) => setAsking({ order, action })} />
                  </li>
                ))}
              </ul>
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

function Row({ order, onAsk }: { order: SaleOrder; onAsk: (action: Action) => void }) {
  const { status, method, reason } = order;
  const name = `${order.who}, ${t.number(order.number).toLowerCase()}`;
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 flex-1 basis-56 gap-1">
          <h2 className="text-xl font-bold break-words">{order.who}</h2>
          <p className="break-words">{nameOf(order)}</p>
          {order.bundle && (
            <p className="text-muted break-words">
              {t.includes(order.items.map((i) => i.title).join(', '))}
            </p>
          )}
          {order.parts > 1 && order.due_on && (
            <p>
              {moduleTexts.orderPart(order)}
              {status === 'PENDING' && `, ${t.due(plainDay(order.due_on), order.late)}`}
            </p>
          )}
          {order.opens.length > 0 && (
            <p className="text-muted break-words">{moduleTexts.opens(order.opens)}</p>
          )}
          {order.together && <p>{moduleTexts.pay.together(order.together.parts)}</p>}
          {order.subscription_id && (
            <p>
              {t.monthOfPlan}
              {status === 'PENDING' &&
                order.due_on &&
                `, ${t.due(plainDay(order.due_on), order.late)}`}
            </p>
          )}
          <p className="text-muted">
            {t.number(order.number)} · {when(order.paid_at ?? order.at)}
          </p>
          {method && <p className="break-words">{t.operation(methods[method], order.reference)}</p>}
          {order.receipt &&
            (order.receipt.url ? (
              <a
                href={order.receipt.url}
                target="_blank"
                rel="noopener"
                className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
              >
                {receipts.see}
              </a>
            ) : (
              <p className="text-muted">{receipts.waits}</p>
            ))}
          {order.coupon && Number(order.discount) > 0 && (
            <p>{t.discount(order.coupon, money(order.discount))}</p>
          )}
          {reason && <p className="break-words">{t.reason(reason)}</p>}
          {order.checking && <p>{t.checkingHelp(t.gatewayPlace(order.gateway))}</p>}
        </div>
        <div className="grid justify-items-start gap-1 sm:justify-items-end">
          <span className="text-xl font-bold">{money(totalOf(order))}</span>
          <Tag
            ok={status === 'PAID'}
            warn={status === 'REVIEW' || order.checking}
            bad={order.late && !order.checking}
          >
            {order.checking ? t.checking : order.late ? t.expired : t.status[status]}
          </Tag>
        </div>
      </div>
      {(status === 'PENDING' || status === 'REVIEW' || status === 'PAID') && (
        <div className="flex flex-wrap gap-3">
          {status !== 'PAID' && (
            <Button aria-label={`${t.confirm}: ${name}`} onClick={() => onAsk('confirm')}>
              {t.confirm}
            </Button>
          )}
          {status === 'REVIEW' && (
            <Button
              look="plain"
              aria-label={`${t.reject}: ${name}`}
              onClick={() => onAsk('reject')}
            >
              {t.reject}
            </Button>
          )}
          {status !== 'REVIEW' && (
            <Button look="plain" aria-label={`${t.annul}: ${name}`} onClick={() => onAsk('annul')}>
              {t.annul}
            </Button>
          )}
        </div>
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
