import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';

import { when } from '../dates';
import { card, PlainText, Tag } from '../participation/common';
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
import { type Method, type Mine, money, type Order, shop } from './api';
import { methods, remote, texts } from './texts';

const t = texts.mine;

/** Las compras de quien estudia: cómo pagar cada una y en qué quedó. */
export function Purchases() {
  const say = useSay();
  const [mine, error, setMine] = useLoad(shop.mine, 'mine');
  return (
    <section className="grid max-w-3xl gap-6">
      <Link
        to="/catalogo"
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {say(t.back)}
      </Link>
      <h1 className="text-4xl font-bold">{t.title}</h1>
      <Loaded value={mine} error={error}>
        {({ data, instructions }) =>
          data.length === 0 ? (
            <div className="grid justify-items-start gap-2">
              <p className="text-lg">{say(t.empty)}</p>
              <Link
                to="/catalogo"
                className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
              >
                {say(t.see)}
              </Link>
            </div>
          ) : (
            <ul className="grid gap-4">
              {data.map((order) => (
                <li key={order.id}>
                  <Purchase order={order} instructions={instructions} onChange={setMine} />
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </section>
  );
}

function Purchase({
  order,
  instructions,
  onChange,
}: {
  order: Order;
  instructions: string | null;
  onChange: (next: Mine) => void;
}) {
  const say = useSay();
  const [open, setOpen] = useState<'report' | 'cancel' | null>(null);
  const course = order.items[0];
  const { status, reason } = order;
  return (
    <article className={card}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 flex-1 basis-56 gap-1">
          <h2 className="text-xl font-bold break-words">
            {order.items.map((i) => i.title).join(', ')}
          </h2>
          <p className="text-muted">
            {texts.number(order.number)} · {when(order.at)}
          </p>
        </div>
        <div className="grid justify-items-start gap-1 sm:justify-items-end">
          <span className="text-xl font-bold">{money(order.total)}</span>
          <Tag warn={status === 'PENDING'}>{t.status[status]}</Tag>
        </div>
      </header>
      {status === 'PENDING' && (
        <>
          {reason && <Notice>{t.rejected(reason)}</Notice>}
          <div className="bg-soft grid gap-1 rounded-xl p-4">
            <h3 className="font-bold">{t.howToPay}</h3>
            {instructions === null ? <p>{t.askThem}</p> : <PlainText text={instructions} />}
          </div>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => setOpen('report')}>{t.report}</Button>
            <Button look="plain" onClick={() => setOpen('cancel')}>
              {t.cancel}
            </Button>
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
      {status === 'PAID' && course?.course_id && (
        <Link
          to={`/cursos/${course.course_id}`}
          className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold"
        >
          {say(t.enter)}
        </Link>
      )}
      {(status === 'CANCELLED' || status === 'REFUNDED') && reason && (
        <p className="break-words">{texts.reason(reason)}</p>
      )}
      {open === 'report' && (
        <Report order={order} onSent={onChange} onClose={() => setOpen(null)} />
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

function Report({
  order,
  onSent,
  onClose,
}: {
  order: Order;
  onSent: (next: Mine) => void;
  onClose: () => void;
}) {
  const [method, setMethod] = useState<Method>(order.method ?? 'YAPE');
  const [reference, setReference] = useState(order.reference ?? '');
  const form = useSubmit(async () => {
    onSent(await shop.report(order.id, method, reference));
    onClose();
  });
  const problem = form.message ?? form.fields.order;
  return (
    <Dialog title={t.reportTitle} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        {problem && <Notice>{problem}</Notice>}
        <Select
          label={t.method}
          options={remote}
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
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.send}
          </Button>
          <Button look="plain" onClick={onClose}>
            {texts.cancel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
