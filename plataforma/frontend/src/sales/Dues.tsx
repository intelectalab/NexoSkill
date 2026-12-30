import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { useEffect, useState } from 'react';

import { briefDay, day, dayOf } from '../dates';
import { Tag } from '../participation/common';
import { useMay } from '../permissions';
import { Pager, Tabs } from '../support/Tabs';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Due, type DueFilter, money, sales } from './api';
import { texts } from './moduleTexts';
import { byHandHere, texts as common } from './texts';

const t = texts.dues;
const cell = 'md:border-line md:border-b md:py-3 md:pr-4 align-middle';

type Asking = { due: Due; what: 'pay' | 'change' };

const partOf = (due: Due) =>
  due.kind === 'COMPANY'
    ? texts.company.charge(due.part, due.parts)
    : texts.orderPart({ kind: due.kind, part: due.part, parts: due.parts });

/** Las cuotas por cobrar: las de cada persona y las de cada empresa. */
export function Dues({ people }: { people: string }) {
  const [show, setShow] = useState<DueFilter>('LATE');
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [asking, setAsking] = useState<Asking | null>(null);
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
    (signal) => sales.dues(show, query, page, signal).then((p) => ({ ...p, show, query })),
    [show, query, page, version].join('|'),
  );
  const again = () => setVersion((n) => n + 1);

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
      <div className="tools">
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
        {({ data, meta, rule, show: of, query: searched }) => (
          <>
            {data.length === 0 ? (
              <Empty>{searched ? t.noMatch : t.empty[of]}</Empty>
            ) : (
              <div className="sheeted max-md:py-2">
                <table className="w-full text-left max-md:block">
                  <thead className="text-muted text-[0.9375rem] max-md:sr-only">
                    <tr>
                      {t.columns.map((name) => (
                        <th key={name} scope="col" className={`${cell} font-semibold`}>
                          {name}
                        </th>
                      ))}
                      <th className={cell}>
                        <span className="sr-only">{t.what}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="max-md:divide-line max-md:grid max-md:divide-y">
                    {data.map((due) => (
                      <Row
                        key={due.id}
                        due={due}
                        people={people}
                        onAsk={setAsking}
                        onDone={again}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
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

function Figure({ name, value }: { name: string; value: string }) {
  return (
    <div className="border-line bg-surface grid gap-1.5 rounded-2xl border p-4 max-sm:last:col-span-2 sm:min-w-48">
      <dt className="text-muted text-[0.9375rem] font-medium">{name}</dt>
      <dd className="text-2xl leading-tight font-bold tabular-nums sm:text-[1.8125rem]">{value}</dd>
    </div>
  );
}

function Row({
  due,
  people,
  onAsk,
  onDone,
}: {
  due: Due;
  people: string;
  onAsk: (asking: Asking) => void;
  onDone: () => void;
}) {
  const reads = useMay('reports.view');
  const remind = useSubmit(async () => {
    await sales.remind(due.id);
    onDone();
  });
  const { status, who } = due;
  const problem = remind.message ?? remind.fields.due ?? remind.fields.order;
  return (
    <tr className="max-md:grid max-md:gap-1 max-md:py-4">
      <th scope="row" className={`${cell} font-bold break-words`}>
        {due.student_id && reads ? (
          <Link
            to={`${people}/${due.student_id}`}
            className="text-brand-ink inline-flex min-h-11 items-center underline"
          >
            {who}
          </Link>
        ) : (
          who
        )}
        {due.company && (
          <span className="text-muted block text-[0.9375rem] font-normal">{t.company}</span>
        )}
      </th>
      <td className={`${cell} break-words`}>{due.title}</td>
      <td className={`${cell} whitespace-nowrap`}>{partOf(due)}</td>
      <td className={`${cell} font-semibold whitespace-nowrap tabular-nums`}>{money(due.total)}</td>
      <td className={cell}>
        <span className="text-muted md:hidden">{t.columns[4]}: </span>
        <span className="whitespace-nowrap">{briefDay(due.due_on)}</span>
      </td>
      <td className={`${cell} whitespace-nowrap`}>
        <Tag ok={status === 'PAID'} warn={status === 'REVIEW'} bad={due.late_days > 0}>
          {due.late_days > 0
            ? t.lateDays(due.late_days)
            : status === 'PAID' && due.paid_at
              ? t.paidOn(day(due.paid_at))
              : t.states[status]}
        </Tag>
      </td>
      <td className={`${cell} max-md:pt-2 md:pr-0`}>
        <div className="flex flex-wrap gap-2 md:justify-end">
          {status === 'PENDING' && (
            <>
              <Button
                look="plain"
                aria-label={`${t.pay}: ${who}, ${partOf(due)}`}
                onClick={() => onAsk({ due, what: 'pay' })}
              >
                {t.pay}
              </Button>
              <Button
                look="plain"
                disabled={remind.busy || due.reminded}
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
                aria-label={`${status === 'PAID' ? t.dropPaid : t.change}: ${who}, ${partOf(due)}`}
                onClick={() => onAsk({ due, what: 'change' })}
              >
                {status === 'PAID' ? t.dropPaid : t.change}
              </Button>
            )
          )}
        </div>
        {problem && <p className="text-bad font-semibold">{problem}</p>}
      </td>
    </tr>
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
