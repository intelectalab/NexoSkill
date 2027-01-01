import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { ArrowLeft } from 'lucide-react';
import { PageTitle } from '../ui/PageTitle';
import { useState } from 'react';

import { plainDay, when } from '../dates';
import { card, PlainText, Tag } from '../participation/common';
import { hrefOf } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { MyPlan } from './MyPlan';
import { type Method, type Mine, money, type MyOrder, nameOf, type Order, shop } from './api';
import { texts as moduleTexts } from './moduleTexts';
import { methods, payPath, receipts, remoteHere, texts } from './texts';

const t = texts.mine;

/** Las compras de quien estudia: cómo pagar cada una y en qué quedó. Con `wanted`, solo la compra de esa cuota y lista para pagarla. */
export function Purchases({ wanted = null }: { wanted?: string | null }) {
  const say = useSay();
  const [mine, error, setMine] = useLoad(shop.mine, 'mine');
  return (
    <section className="grid gap-6">
      <Link
        to="/catalogo"
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {say(t.back)}
      </Link>
      <PageTitle>{t.title}</PageTitle>
      <Loaded value={mine} error={error}>
        {({ data, instructions, plan }) =>
          data.length === 0 ? (
            <Empty
              action={
                <Link
                  to="/catalogo"
                  className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
                >
                  {say(t.see)}
                </Link>
              }
            >
              {say(t.empty)}
            </Empty>
          ) : (
            <>
              {plan?.status === 'ACTIVE' && <MyPlan plan={plan} onChange={setMine} />}
              <ul className="grid gap-4">
                {only(plansOf(data), wanted).map((orders) => (
                  <li key={orders[0].id}>
                    <Purchase
                      wanted={wanted}
                      orders={orders}
                      instructions={instructions}
                      onChange={setMine}
                    />
                  </li>
                ))}
              </ul>
              {wanted !== null && data.some((o) => o.id === wanted) && (
                <Link
                  to="/catalogo/compras"
                  className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold"
                >
                  {t.all}
                </Link>
              )}
            </>
          )
        }
      </Loaded>
    </section>
  );
}

/** Las cuotas de una misma compra van juntas, en su orden. */
function plansOf(orders: MyOrder[]): [MyOrder, ...MyOrder[]][] {
  const plans = new Map<string, [MyOrder, ...MyOrder[]]>();
  for (const order of orders) {
    const key = order.plan_id ?? order.id;
    const plan = plans.get(key);
    if (plan) plan.push(order);
    else plans.set(key, [order]);
  }
  return [...plans.values()].map((plan) => plan.sort((a, b) => a.part - b.part));
}

/** La compra de esa cuota, si es suya; si no, todas. */
const only = (plans: [MyOrder, ...MyOrder[]][], wanted: string | null) => {
  const its = plans.filter((orders) => orders.some((o) => o.id === wanted));
  return its.length > 0 ? its : plans;
};

function Purchase({
  wanted,
  orders,
  instructions,
  onChange,
}: {
  wanted: string | null;
  orders: [MyOrder, ...MyOrder[]];
  instructions: string | null;
  onChange: (next: Mine) => void;
}) {
  const say = useSay();
  const [open, setOpen] = useState<'report' | 'cancel' | null>(null);
  // La que se eligió pagar o, si no, la que toca: la primera sin pagar; si no queda ninguna, la última
  const order =
    orders.find((o) => o.id === wanted && o.status !== 'PAID') ??
    orders.find((o) => o.status === 'REVIEW' || o.status === 'PENDING') ??
    orders.at(-1) ??
    orders[0];
  // Por módulos se puede adelantar: las que siguen sin pagar, en su orden
  const next =
    order.kind === 'NORMAL'
      ? [order]
      : orders.filter((o) => o.status === 'PENDING' && o.part >= order.part);
  const [count, setCount] = useState(1);
  const inside = orders.some((o) => o.status === 'PAID');
  const [first] = order.items;
  const { status, reason } = order;
  return (
    <article className={card}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 flex-1 basis-56 gap-1">
          <h2 className="text-xl font-bold break-words">{nameOf(order)}</h2>
          {order.bundle && (
            <p className="break-words">
              {texts.includes(order.items.map((i) => i.title).join(', '))}
            </p>
          )}
          <p className="text-muted">
            {texts.number(order.number)} · {when(order.at)}
          </p>
          {order.parts > 1 && (
            <p>
              {moduleTexts.orderPart(order)}
              {status === 'PENDING' &&
                order.due_on &&
                `, ${texts.due(plainDay(order.due_on), order.late)}`}
            </p>
          )}
          {order.opens.length > 0 && status !== 'PAID' && (
            <p className="text-muted break-words">{moduleTexts.opens(order.opens)}</p>
          )}
          {order.together && <p>{moduleTexts.pay.together(order.together.parts)}</p>}
          {order.subscription_id && (
            <p>
              {texts.monthOfPlan}
              {status === 'PENDING' &&
                order.due_on &&
                `, ${texts.due(plainDay(order.due_on), order.late)}`}
            </p>
          )}
          {orders[0].coupon && <p>{texts.discount(orders[0].coupon, money(orders[0].discount))}</p>}
        </div>
        <div className="grid justify-items-start gap-1 sm:justify-items-end">
          <span className="text-xl font-bold">{money(order.together?.total ?? order.total)}</span>
          <Tag
            ok={status === 'PAID'}
            warn={status === 'PENDING' || status === 'REVIEW'}
            bad={order.late}
          >
            {order.checking ? t.checking : order.late ? texts.expired : t.status[status]}
          </Tag>
        </div>
      </header>
      {order.checking && <p>{t.checkingDetail}</p>}
      {status === 'PENDING' && !order.checking && (
        <>
          {reason && <Notice>{t.rejected(reason)}</Notice>}
          {order.online && (
            <div className="grid justify-items-start gap-2">
              {next.length > 1 && (
                <HowMany
                  label={moduleTexts.pay.count}
                  orders={next}
                  value={count}
                  onChange={setCount}
                />
              )}
              {/* Sin Link: la página de pago se carga entera */}
              <a
                href={hrefOf(payPath(order.id, Math.min(count, next.length)))}
                className="rounded-button bg-brand text-on-brand inline-flex min-h-12 items-center px-6 font-semibold no-underline hover:brightness-110"
              >
                {t.payOnline()}
              </a>
              {!order.subscription_id && (
                <p className="text-muted">
                  {inside ? moduleTexts.pay.opened : say(t.payOnlineHint)}
                </p>
              )}
            </div>
          )}
          <div className="bg-soft grid gap-1 rounded-xl p-4">
            <h3 className="font-bold">{order.online ? t.otherWay : t.howToPay}</h3>
            {instructions === null ? <p>{t.askThem}</p> : <PlainText text={instructions} />}
          </div>
          <div className="flex flex-wrap gap-3">
            <Button look={order.online ? 'plain' : 'main'} onClick={() => setOpen('report')}>
              {t.report}
            </Button>
            {/* Un mes que ya corre no se anula suelto: se cancela el plan. Lo que puso la institución, lo quita ella */}
            {!inside && !order.by_hand && !(order.subscription_id && order.due_on) && (
              <Button look="plain" onClick={() => setOpen('cancel')}>
                {t.cancel}
              </Button>
            )}
          </div>
        </>
      )}
      {status === 'REVIEW' && order.method && (
        <>
          <p>
            {texts.operation(methods[order.method], order.reference)}. {t.waiting}
          </p>
          <Button look="plain" className="justify-self-start" onClick={() => setOpen('report')}>
            {t.fix}
          </Button>
        </>
      )}
      {orders.length > 1 && (
        <details open={order.kind !== 'NORMAL'}>
          <summary className="min-h-11 cursor-pointer content-center font-semibold">
            {t.installments}
          </summary>
          <ul className="grid gap-2 pb-2">
            {orders.map((o) => (
              <li key={o.id} className="flex flex-wrap justify-between gap-x-4">
                <span className="min-w-0 break-words">
                  {moduleTexts.orderPart(o)}
                  {o.due_on && `, ${plainDay(o.due_on)}`}
                  {o.opens.length > 0 && (
                    <span className="text-muted block text-[0.9375rem]">
                      {moduleTexts.opens(o.opens)}
                    </span>
                  )}
                </span>
                <span>
                  {money(o.total)} · {o.late ? texts.expired : t.status[o.status]}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {inside && first && !order.subscription_id && (
        <Link
          to={order.bundle || first.course_id === null ? '/cursos' : `/cursos/${first.course_id}`}
          className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold"
        >
          {say(order.bundle ? t.enterMany : t.enter)}
        </Link>
      )}
      {(status === 'CANCELLED' || status === 'REFUNDED') && reason && (
        <p className="break-words">{texts.reason(reason)}</p>
      )}
      {open === 'report' && (
        <Report
          order={order}
          next={
            order.kind === 'NORMAL'
              ? [order]
              : orders.filter((o) => o.part >= order.part && o.status !== 'PAID')
          }
          onSent={onChange}
          onClose={() => setOpen(null)}
        />
      )}
      {open === 'cancel' && (
        <Confirm
          title={t.cancelTitle}
          detail={say(t.cancelDetail)}
          action={t.cancelYes}
          cancel={t.cancelNo}
          onConfirm={async () => onChange(await shop.cancel(order.id))}
          onClose={() => setOpen(null)}
        />
      )}
    </article>
  );
}

/** Cuántas cuotas seguidas se pagan en una sola operación, y cuánto suman. */
function HowMany({
  label,
  orders,
  value,
  error,
  onChange,
}: {
  label: string;
  orders: Order[];
  value: number;
  error?: string | undefined;
  onChange: (count: number) => void;
}) {
  const [first] = orders;
  return (
    first && (
      <Select
        label={label}
        options={Object.fromEntries(
          orders.map((last, i) => [
            i + 1,
            moduleTexts.pay.option(
              moduleTexts.pay.span(moduleTexts.orderPart(first), moduleTexts.orderPart(last)),
              money(sumOf(orders.slice(0, i + 1))),
            ),
          ]),
        )}
        value={Math.min(value, orders.length)}
        error={error}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    )
  );
}

const sumOf = (orders: Order[]) =>
  (orders.reduce((sum, o) => sum + Math.round(Number(o.total) * 100), 0) / 100).toFixed(2);

function Report({
  order,
  next,
  onSent,
  onClose,
}: {
  order: Order;
  /** Las que puede haber pagado en esa operación, empezando por esta. */
  next: Order[];
  onSent: (next: Mine) => void;
  onClose: () => void;
}) {
  const [method, setMethod] = useState<Method>(() => {
    const known = Object.keys(remoteHere()) as Method[];
    return known.find((m) => m === order.method) ?? known[0] ?? 'TRANSFER';
  });
  const [reference, setReference] = useState(order.reference ?? '');
  const [count, setCount] = useState(order.together?.parts ?? 1);
  const [file, setFile] = useState<File | null>(null);
  const form = useSubmit(async () => {
    const receipt = file === null ? null : (await shop.receipt(file)).id;
    onSent(await shop.report(order.id, method, reference, Math.min(count, next.length), receipt));
    onClose();
  });
  const problem = form.message ?? form.fields.order;
  return (
    <Dialog title={t.reportTitle} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        {problem && <Notice>{problem}</Notice>}
        {next.length > 1 && (
          <HowMany
            label={moduleTexts.pay.countReported}
            orders={next}
            value={count}
            error={form.fields.parts}
            onChange={setCount}
          />
        )}
        <Select
          label={t.method}
          options={remoteHere()}
          value={method}
          error={form.fields.method}
          onChange={(e) => setMethod(e.target.value as Method)}
        />
        <Field
          label={t.reference}
          hint={t.referenceHint}
          value={reference}
          maxLength={40}
          autoComplete="off"
          error={form.fields.reference}
          onChange={(e) => setReference(e.target.value)}
        />
        <Field
          label={receipts.label}
          hint={receipts.hint}
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          className="py-2.5"
          error={form.fields.file ?? form.fields.receipt}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.send}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
