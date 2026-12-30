import { useState } from 'react';

import { Empty } from '../ui/Empty';
import { day, plainDay } from '../dates';
import { PageTitle } from '../ui/PageTitle';
import { card, PlainText, Tag } from '../participation/common';
import { hrefOf } from '../router';
import { useFeature } from '../template';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { money } from './api';
import { monthly, type MyCharge, type MyMonths as Months } from './monthlyApi';
import { monthlyTexts as t, monthPath } from './monthlyTexts';
import { Back, cameBack, Checkout, Out } from './Pay';
import { methods, texts } from './texts';

/** «Mis pagos» de quien estudia. */
export function MyMonths() {
  return (
    <section className="grid max-w-3xl gap-6">
      <PageTitle>{t.mine.title}</PageTitle>
      <Payments child={null} />
    </section>
  );
}

/** Lo que se paga cada mes por alguien. `child`: el alumno, si paga su familia. */
export function Payments({ child }: { child: string | null }) {
  const [mine, error] = useLoad((signal) => monthly.mine(child, signal), child ?? 'mine');
  return (
    <Loaded value={mine} error={error}>
      {(mine) => (mine.on ? <Months mine={mine} child={child} /> : <Off buys={child === null} />)}
    </Loaded>
  );
}

function Off({ buys }: { buys: boolean }) {
  const sells = useFeature('sales');
  return (
    <div className="grid justify-items-start gap-2">
      <p className="text-lg">{t.mine.off}</p>
      {buys && sells && (
        <Link
          to="/catalogo/compras"
          className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
        >
          {t.mine.purchases}
        </Link>
      )}
    </div>
  );
}

function Months({ mine, child }: { mine: Months; child: string | null }) {
  // Con pago en línea sobra decir a dónde transferir
  const byHand = mine.due.some((c) => !c.online && !c.checking);
  return (
    <>
      {mine.due.length === 0 ? (
        <Empty>{t.mine.nothing}</Empty>
      ) : (
        <ul className="grid gap-4">
          {mine.due.map((c) => (
            <li key={c.id} className={card}>
              <Due charge={c} child={child} />
            </li>
          ))}
        </ul>
      )}
      {byHand && (
        <section className="grid gap-2">
          <h2 className="text-2xl font-bold">{t.mine.how}</h2>
          {mine.instructions === null ? (
            <p>{t.mine.ask}</p>
          ) : (
            <PlainText text={mine.instructions} />
          )}
          <p className="text-muted">{t.mine.byHand}</p>
        </section>
      )}
      <section className="grid gap-3">
        <h2 className="text-2xl font-bold">{t.mine.history}</h2>
        {mine.history.length === 0 ? (
          <p className="text-muted">{t.mine.noHistory}</p>
        ) : (
          <ul className="border-line bg-surface divide-line divide-y rounded-2xl border">
            {mine.history.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-4"
              >
                <span className="grid">
                  <span className="font-bold">{t.mine.of(c.name, c.month)}</span>
                  <span className="text-muted">
                    {c.paid_at && day(c.paid_at)}
                    {c.method && `, ${methods[c.method]}`}
                  </span>
                </span>
                <span className="font-semibold tabular-nums">{money(c.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Due({ charge: c, child }: { charge: MyCharge; child: string | null }) {
  const late = c.state === 'LATE' || c.state === 'PAUSED';
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="grid justify-items-start gap-1">
        <p className="text-muted">{t.mine.of(c.name, c.month)}</p>
        <p className="text-3xl font-bold tabular-nums">{money(c.amount)}</p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Tag ok={c.state === 'PAID'} bad={late}>
            {t.states[c.state]}
          </Tag>
          <span>
            {c.state === 'EXTENDED' && c.extended_to
              ? t.until(plainDay(c.extended_to))
              : late
                ? t.wasDue(plainDay(c.due_on))
                : t.due(plainDay(c.due_on))}
          </span>
        </p>
        {c.state === 'PAUSED' && <p>{t.mine.paused}</p>}
        {c.checking && <p className="font-semibold">{t.mine.checking}</p>}
      </div>
      {c.online && (
        // Sin Link: la página de pago se carga entera
        <a
          href={hrefOf(monthPath(c.id, child))}
          className="rounded-button bg-brand text-on-brand inline-flex min-h-12 items-center px-6 font-semibold no-underline hover:brightness-110"
        >
          {t.mine.now}
        </a>
      )}
    </div>
  );
}

/** Pagar un mes con tarjeta o Yape. */
export function PayMonth({ id }: { id: string }) {
  // De qué hijo es, si paga su familia
  const child = new URLSearchParams(location.search).get('de');
  const [returned, setReturned] = useState(cameBack);
  const [form, error] = useLoad(
    (signal) => (returned ? Promise.resolve(null) : monthly.form(id, child, signal)),
    `${id}/${String(returned)}`,
  );
  if (returned)
    return (
      <section className="grid max-w-2xl gap-6">
        <PageTitle>{t.payPage.title}</PageTitle>
        <Back
          ask={() => monthly.back(id, child)}
          leave={() => monthly.leave(id, child)}
          onFree={() => setReturned(false)}
        >
          <h2 className="text-2xl font-bold">{t.payPage.paid}</h2>
          <p className="text-lg">{t.payPage.paidDetail}</p>
        </Back>
        <Out to="/pagos">{t.payPage.back}</Out>
      </section>
    );
  return (
    <section className="grid max-w-2xl gap-6">
      <PageTitle>{t.payPage.title}</PageTitle>
      <Loaded value={form} error={error}>
        {(form) => (
          <Checkout
            form={form}
            send={(source) => monthly.pay(id, child, source)}
            leave={() => monthly.leave(id, child)}
            paid={
              <>
                <h2 className="text-2xl font-bold">{t.payPage.paid}</h2>
                <p className="text-lg">{t.payPage.paidDetail}</p>
              </>
            }
            unknown={
              <>
                <h2 className="text-2xl font-bold">{texts.pay.unknown}</h2>
                <p className="text-lg">{t.mine.checking}</p>
              </>
            }
          >
            <h2 className="text-xl font-bold break-words">{form.title}</h2>
          </Checkout>
        )}
      </Loaded>
      <Out to="/pagos">{t.payPage.back}</Out>
    </section>
  );
}
