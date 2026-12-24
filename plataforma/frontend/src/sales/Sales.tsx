import { useEffect, useState } from 'react';

import { plainDay, when } from '../dates';
import { institutionLeads } from '../leads/api';
import { Leads } from '../leads/Leads';
import { card, Tag } from '../participation/common';
import { Pager, Tabs } from '../support/Tabs';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { tabLook, tabRow } from '../ui/tab';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Filter, money, nameOf, type SaleOrder, sales } from './api';
import { Companies } from './Companies';
import { Plans } from './Plans';
import { Prices } from './Prices';
import { WebSettings } from './WebSettings';
import { Bundles, Coupons } from './Products';
import { Register } from './Register';
import { byHand, methods, texts as t } from './texts';

/** Lo que vende la institución: los pagos por confirmar, y a cuánto y cómo se paga. */
const tabs = {
  orders: ['/ventas', Orders],
  prices: ['/ventas/precios', Prices],
  bundles: ['/ventas/paquetes', Bundles],
  plans: ['/ventas/planes', Plans],
  coupons: ['/ventas/cupones', Coupons],
  companies: ['/ventas/empresas', Companies],
  leads: ['/ventas/prospectos', () => <Leads api={institutionLeads} whose="institution" />],
  site: ['/ventas/pagina', WebSettings],
} as const;
type Tab = keyof typeof tabs;

export function Sales({ part }: { part: string | undefined }) {
  const say = useSay();
  const names = Object.keys(tabs) as Tab[];
  const tab = names.find((name) => tabs[name][0] === `/ventas/${part ?? ''}`) ?? 'orders';
  const Page = tabs[tab][1];
  return (
    <section className="grid gap-6">
      <header className="grid gap-2">
        <h1 className="text-4xl font-bold">{t.title}</h1>
        <p className="text-muted text-lg">{say(t.about)}</p>
      </header>
      <nav aria-label={t.sections} className={tabRow}>
        {names.map((name) => (
          <Link
            key={name}
            to={tabs[name][0]}
            aria-current={tab === name ? 'page' : undefined}
            className={`${tabLook(tab === name)} flex items-center no-underline`}
          >
            {t[name]}
          </Link>
        ))}
      </nav>
      <Page />
    </section>
  );
}

type Action = 'confirm' | 'reject' | 'annul';

function Orders() {
  const say = useSay();
  const [status, setStatus] = useState<Filter>('REVIEW');
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [asking, setAsking] = useState<{ order: SaleOrder; action: Action } | null>(null);
  const [registering, setRegistering] = useState(false);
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

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        {shown && (
          <div className="flex flex-wrap gap-x-12 gap-y-4">
            <Total label={t.month} amount={shown.month.total}>
              {t.monthCount(shown.month.count)}
            </Total>
            {shown.late.count > 0 && (
              <Total label={t.late} amount={shown.late.total}>
                {t.lateCount(shown.late.count)}
              </Total>
            )}
          </div>
        )}
        <Button onClick={() => setRegistering(true)}>{t.register}</Button>
      </div>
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
      <div className="max-w-md">
        <Field
          label={t.search}
          type="search"
          value={typed}
          maxLength={100}
          onChange={(e) => setTyped(e.target.value)}
        />
      </div>
      <Loaded value={shown} error={error}>
        {({ data, meta, status: of, query: searched }) => (
          <>
            {data.length === 0 ? (
              <p className="text-lg">{searched ? t.noMatch : t.empty[of]}</p>
            ) : (
              <ul className="grid gap-4">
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
          onDone={(order) => {
            setRegistering(false);
            setDone(say(t.registered(order.who, nameOf(order))));
            again();
          }}
          onClose={() => setRegistering(false)}
        />
      )}
    </>
  );
}

function Total({ label, amount, children }: { label: string; amount: string; children: string }) {
  return (
    <p className="grid gap-1">
      <span className="text-muted">{label}</span>
      <span className="text-3xl font-bold">{money(amount)}</span>
      <span>{children}</span>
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
              {t.part(order.part, order.parts)}
              {status === 'PENDING' && `, ${t.due(plainDay(order.due_on), order.late)}`}
            </p>
          )}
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
          {order.coupon && Number(order.discount) > 0 && (
            <p>{t.discount(order.coupon, money(order.discount))}</p>
          )}
          {reason && <p className="break-words">{t.reason(reason)}</p>}
          {order.checking && <p>{t.checkingHelp}</p>}
        </div>
        <div className="grid justify-items-start gap-1 sm:justify-items-end">
          <span className="text-xl font-bold">{money(order.total)}</span>
          <Tag warn={status === 'REVIEW' || order.late || order.checking}>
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
            money(order.total),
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
              ? t.annulOnline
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
              options={{ '': t.chooseMethod, ...byHand }}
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
          <Button look="plain" onClick={onClose}>
            {t.cancel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
