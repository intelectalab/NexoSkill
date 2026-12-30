import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { useEffect, useState } from 'react';

import { briefDay, day, plainDay } from '../dates';
import { card, Tag } from '../participation/common';
import { useMay } from '../permissions';
import { Pager, Tabs } from '../support/Tabs';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { Switch } from '../ui/Switch';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { money } from './api';
import {
  type Fee,
  monthly,
  type MonthFilter,
  type MonthlyPage,
  type PersonCharge,
} from './monthlyApi';
import { monthlyTexts as t, monthName } from './monthlyTexts';
import { Online } from './Online';
import { HowToPay } from './Prices';
import { byHandHere, methods, texts as common } from './texts';

const cell = 'md:border-line md:border-b md:py-3 md:pr-4 align-middle';

/** El cobro que se repite cada mes: cómo es, quién pagó y quién falta. */
export function Monthly({ people }: { people: string }) {
  const [show, setShow] = useState<MonthFilter>('ALL');
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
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
    (signal) => monthly.page(show, query, page, signal).then((p) => ({ ...p, show, query })),
    [show, query, page, version].join('|'),
  );
  const again = (said: string | null) => {
    setDone(said);
    setVersion((n) => n + 1);
  };
  return (
    <>
      <p className="text-muted max-w-prose text-lg">{t.about}</p>
      <Loaded value={shown} error={error}>
        {(all) => (
          <>
            <Setup key={JSON.stringify(all.fee)} page={all} onSaved={() => again(t.saved)} />
            <p role="status" className={done ? 'text-ok font-semibold' : 'sr-only'}>
              {done}
            </p>
            {all.fee?.is_on && (
              <>
                {all.first_on && <p className="text-lg">{t.firstOn(plainDay(all.first_on))}</p>}
                <dl className="grid gap-x-12 gap-y-4 sm:flex sm:flex-wrap">
                  <Figure name={t.paidCount} value={t.of(all.numbers.paid, all.numbers.total)} />
                  <Figure name={t.collected} value={money(all.numbers.collected)} />
                  <Figure name={t.owed} value={money(all.numbers.owed)} />
                </dl>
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
                <List
                  page={all}
                  searched={all.query}
                  show={all.show}
                  people={people}
                  onDone={again}
                />
                <Pager page={page} pages={all.meta.pages} onChange={setPage} />
                <HowToPay instructions={all.instructions} />
                <Online />
              </>
            )}
          </>
        )}
      </Loaded>
    </>
  );
}

function Figure({ name, value }: { name: string; value: string }) {
  return (
    <div className="grid gap-1">
      <dt className="text-muted">{name}</dt>
      <dd className="text-3xl font-bold tabular-nums">{value}</dd>
    </div>
  );
}

function Setup({ page, onSaved }: { page: MonthlyPage; onSaved: () => void }) {
  const say = useSay();
  const { fee, payer } = page;
  const running = fee?.is_on === true;
  const [on, setOn] = useState(running);
  const [stopping, setStopping] = useState(false);
  const [name, setName] = useState(fee?.name ?? '');
  const [amount, setAmount] = useState(fee?.amount ?? '');
  const [dueDay, setDueDay] = useState(fee ? String(fee.due_day) : '');
  const [grace, setGrace] = useState(fee ? String(fee.grace_days) : '');
  const [pauses, setPauses] = useState(fee?.pauses ?? false);
  const form = useSubmit(async () => {
    const next = {
      is_on: true,
      name,
      amount: amount.trim().replace(',', '.'),
      due_day: dueDay,
      grace_days: grace,
      pauses,
    };
    await monthly.save(next as unknown as Fee);
    onSaved();
  });
  return (
    <form onSubmit={form.onSubmit} noValidate className={card}>
      <div className="grid justify-items-start gap-1">
        <Switch
          label={t.on}
          on={on}
          onChange={(next) => (running ? setStopping(true) : setOn(next))}
        />
        <p className="text-muted">{say(t.who[payer])}</p>
      </div>
      {on && (
        <>
          {form.message && <Notice>{form.message}</Notice>}
          <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field
              label={t.name}
              value={name}
              maxLength={30}
              autoComplete="off"
              hint={t.names[payer]}
              error={form.fields.name}
              onChange={(e) => setName(e.target.value)}
            />
            <Field
              label={t.amount}
              value={amount}
              inputMode="decimal"
              maxLength={9}
              autoComplete="off"
              error={form.fields.amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <Field
              label={t.dueDay}
              type="number"
              min={1}
              max={28}
              value={dueDay}
              hint={t.dueDayHint}
              error={form.fields.due_day}
              onChange={(e) => setDueDay(e.target.value)}
            />
            <Field
              label={t.grace}
              type="number"
              min={0}
              max={20}
              value={grace}
              hint={t.graceHint}
              error={form.fields.grace_days}
              onChange={(e) => setGrace(e.target.value)}
            />
          </div>
          {page.may_pause ? (
            <div className="grid justify-items-start gap-1">
              <Switch label={t.pause} on={pauses} onChange={setPauses} />
              <p className="text-muted">{t.pauseHint}</p>
            </div>
          ) : (
            <p className="text-muted">{say(t.neverStops)}</p>
          )}
          <p className="text-muted max-w-prose">{say(running ? t.saveHint : t.startHint[payer])}</p>
          <Button type="submit" disabled={form.busy} className="justify-self-start">
            {running ? t.save : t.start}
          </Button>
        </>
      )}
      {stopping && fee && (
        <Confirm
          title={t.stopTitle}
          detail={t.stopDetail}
          action={t.stop}
          onConfirm={async () => {
            await monthly.save({ ...fee, is_on: false });
            onSaved();
          }}
          onClose={() => setStopping(false)}
        />
      )}
    </form>
  );
}

function List({
  page,
  searched,
  show,
  people,
  onDone,
}: {
  page: MonthlyPage;
  searched: string;
  show: MonthFilter;
  people: string;
  onDone: (said: string) => void;
}) {
  const say = useSay();
  const [asking, setAsking] = useState<{ charge: PersonCharge; what: 'pay' | 'undo' } | null>(null);
  if (page.data.length === 0) return <Empty>{searched ? t.noMatch : say(t.empty[show])}</Empty>;
  return (
    <>
      <div className="sheeted max-md:py-2">
        <table className="w-full text-left max-md:block">
          <thead className="text-muted text-[0.9375rem] max-md:sr-only">
            <tr>
              {t.columns.map((name) => (
                <th key={name} scope="col" className={`${cell} font-semibold`}>
                  {say(name)}
                </th>
              ))}
              <th className={cell}>
                <span className="sr-only">{t.what}</span>
              </th>
            </tr>
          </thead>
          <tbody className="max-md:divide-line max-md:grid max-md:divide-y">
            {page.data.map((charge) => (
              <Row
                key={charge.id}
                charge={charge}
                family={page.payer === 'FAMILY'}
                people={people}
                onAsk={(what) => setAsking({ charge, what })}
                onDone={onDone}
              />
            ))}
          </tbody>
        </table>
      </div>
      {asking?.what === 'pay' && (
        <Collect
          charge={asking.charge}
          onDone={() => {
            setAsking(null);
            onDone(t.paid(asking.charge.who));
          }}
          onClose={() => setAsking(null)}
        />
      )}
      {asking?.what === 'undo' && (
        <Confirm
          title={t.undoTitle}
          detail={t.undoDetail(asking.charge.who)}
          action={t.undo}
          onConfirm={async () => {
            await monthly.undo(asking.charge.id);
            onDone(t.saved);
          }}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  );
}

const when = (c: PersonCharge) =>
  c.state === 'EXTENDED' && c.extended_to
    ? t.until(briefDay(c.extended_to))
    : c.state === 'DUE'
      ? t.due(briefDay(c.due_on))
      : t.wasDue(briefDay(c.due_on));

function Row({
  charge: c,
  family,
  people,
  onAsk,
  onDone,
}: {
  charge: PersonCharge;
  family: boolean;
  people: string;
  onAsk: (what: 'pay' | 'undo') => void;
  onDone: (said: string) => void;
}) {
  const reads = useMay('reports.view');
  const extend = useSubmit(async () => {
    await monthly.extend(c.id);
    onDone(t.extended(c.who));
  });
  const problem = extend.message ?? extend.fields.charge;
  return (
    <tr className="max-md:grid max-md:gap-1 max-md:py-4">
      <th scope="row" className={`${cell} font-bold break-words`}>
        {reads ? (
          <Link
            to={`${people}/${c.student_id}`}
            className="text-brand-ink inline-flex min-h-11 items-center underline"
          >
            {c.who}
          </Link>
        ) : (
          c.who
        )}
        {family && (
          <span className="text-muted block text-[0.9375rem] font-normal">
            {c.payers.length > 0 ? t.paysBy(c.payers) : t.noFamily}
          </span>
        )}
      </th>
      <td className={cell}>
        <span className="capitalize">{monthName(c.month)}</span>
        <span className="font-semibold whitespace-nowrap tabular-nums md:block">
          {' '}
          {money(c.amount)}
        </span>
      </td>
      <td className={cell}>
        <Tag ok={c.state === 'PAID'} bad={c.state === 'LATE' || c.state === 'PAUSED'}>
          {t.states[c.state]}
        </Tag>
        {c.state !== 'PAID' && (
          <span className="text-muted block text-[0.9375rem]">
            {c.checking ? t.checking : when(c)}
          </span>
        )}
      </td>
      <td className={cell}>
        <span className="text-muted md:hidden">{t.columns[3]}: </span>
        {c.last ? (
          <>
            <span className="whitespace-nowrap">{day(c.last.at)}</span>
            <span className="text-muted text-[0.9375rem] md:block"> {methods[c.last.method]}</span>
          </>
        ) : (
          t.never
        )}
      </td>
      <td className={`${cell} max-md:pt-2 md:pr-0`}>
        <div className="flex flex-wrap gap-2 md:justify-end">
          {c.state === 'PAID'
            ? c.method !== 'ONLINE' && (
                <Button
                  look="plain"
                  aria-label={`${t.undo}: ${c.who}`}
                  onClick={() => onAsk('undo')}
                >
                  {t.undo}
                </Button>
              )
            : !c.checking && (
                <>
                  <Button
                    look="plain"
                    aria-label={`${t.pay}: ${c.who}`}
                    onClick={() => onAsk('pay')}
                  >
                    {t.pay}
                  </Button>
                  <Button
                    look="plain"
                    disabled={extend.busy}
                    aria-label={`${t.extend}: ${c.who}`}
                    onClick={extend.run}
                  >
                    {t.extend}
                  </Button>
                </>
              )}
        </div>
        {problem && <p className="text-bad font-semibold">{problem}</p>}
      </td>
    </tr>
  );
}

function Collect({
  charge,
  onDone,
  onClose,
}: {
  charge: PersonCharge;
  onDone: () => void;
  onClose: () => void;
}) {
  const [method, setMethod] = useState('');
  const [reference, setReference] = useState('');
  const form = useSubmit(async () => {
    await monthly.collect(charge.id, { method, reference });
    onDone();
  });
  const problem = form.message ?? form.fields.charge;
  return (
    <Dialog title={t.pay} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        <p className="text-muted break-words">{t.mine.of(charge.name, charge.month)}</p>
        <p className="break-words">{t.payDetail(charge.who, money(charge.amount))}</p>
        {problem && <Notice>{problem}</Notice>}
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
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.pay}
          </Button>
          <Cancel onClose={onClose}>{common.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
