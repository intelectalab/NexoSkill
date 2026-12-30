import { PageActions, PageNote } from '../ui/PageTitle';
import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { phoneCountry } from '../countries';
import { day, plainDay } from '../dates';
import { Tag } from '../participation/common';
import { Pager } from '../support/Tabs';
import { Bar } from '../ui/Bar';
import { Button } from '../ui/Button';
import { ContactRows } from '../ui/ContactRows';
import { Confirm } from '../ui/Confirm';
import { csv, download } from '../ui/csv';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { PhoneField } from '../ui/PhoneField';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import {
  companies,
  type Charge,
  type Company,
  type CompanyInput,
  type CompanyRow,
  type Deal,
  money,
  type OpenCompany,
  sales,
  type Worker,
} from './api';
import { EnrollWorkers } from './EnrollWorkers';
import { texts as moduleTexts } from './moduleTexts';
import { byHandHere, methods, texts } from './texts';

const t = texts.company;
const m = moduleTexts.company;
const fullName = (w: Worker) => `${w.first_name} ${w.last_name}`;

/** Las empresas que pagan los cursos de sus trabajadores. */
export function Companies() {
  const [open, setOpen] = useState<string | null>(null);
  return open === null ? (
    <List onOpen={setOpen} />
  ) : (
    <Detail id={open} onBack={() => setOpen(null)} />
  );
}

function List({ onOpen }: { onOpen: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [sort, setSort] = useState<'name' | 'contact'>('name');
  const [down, setDown] = useState(false);
  const [shown, error] = useLoad(
    (signal) => companies.list(query, page, signal, sort, down),
    `${query}/${String(page)}/${sort}/${String(down)}`,
  );
  return (
    <div className="grid gap-6">
      <PageNote>{t.about}</PageNote>
      <PageActions>
        <Button onClick={() => setAdding(true)}>{t.add}</Button>
      </PageActions>
      <div className="max-w-md">
        <Field
          label={t.search}
          type="search"
          maxLength={100}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
        />
      </div>
      <Loaded value={shown} error={error}>
        {({ data, meta }) => (
          <>
            {data.length === 0 ? (
              <Empty>{query.trim() === '' ? t.empty : t.noMatch}</Empty>
            ) : (
              <div className="sheet">
                <div
                  className={`text-muted border-line hidden gap-4 border-b px-6 py-1 text-[0.9375rem] lg:grid ${columns}`}
                >
                  {(['name', 'contact'] as const).map((by) => (
                    <button
                      key={by}
                      type="button"
                      aria-pressed={sort === by}
                      aria-label={t.sortBy(t.columns[by])}
                      onClick={() => {
                        setSort(by);
                        setDown(sort === by && !down);
                        setPage(1);
                      }}
                      className="hover:text-ink aria-pressed:text-ink min-h-9 text-left font-semibold"
                    >
                      {t.columns[by]} {sort === by && (down ? '↓' : '↑')}
                    </button>
                  ))}
                  <span className="self-center">{t.columns.reach}</span>
                  <span className="self-center">{t.columns.tax}</span>
                  <span className="self-center">{t.columns.workers}</span>
                </div>
                <ul className="divide-line divide-y">
                  {data.map((company) => (
                    <Row key={company.id} company={company} onOpen={() => onOpen(company.id)} />
                  ))}
                </ul>
              </div>
            )}
            <Pager page={meta.page} pages={meta.pages} onChange={setPage} />
          </>
        )}
      </Loaded>
      {adding && (
        <Edit
          company={null}
          onDone={(saved) => onOpen(saved.id)}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  );
}

const columns =
  'lg:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1.8fr)_minmax(0,1fr)_minmax(0,1.6fr)]';

/** Todo lo que se puede buscar está a la vista: contacto, teléfono, correo y RUC. */
function Row({ company, onOpen }: { company: CompanyRow; onOpen: () => void }) {
  const [first, ...rest] = company.contacts;
  const reach = [company.phone ?? first?.phone, company.email ?? first?.email].filter(Boolean);
  return (
    <li>
      <button
        type="button"
        aria-label={`${t.see}: ${company.name}`}
        onClick={onOpen}
        className={`hover:bg-soft grid w-full items-center gap-x-4 gap-y-1 px-3 py-3 text-left ${columns}`}
      >
        <span className="font-semibold break-words">{company.name}</span>
        <span className="grid break-words">
          {first && <span>{first.name}</span>}
          {(first?.job ?? rest.length > 0) && (
            <span className="text-muted text-[0.9375rem]">
              {[first?.job, rest.length > 0 && t.moreContacts(rest.length)]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
        </span>
        <span className="text-muted grid break-all">
          {reach.map((x) => (
            <span key={x}>{x}</span>
          ))}
        </span>
        <span className="tabular-nums">
          {company.tax_id && (
            <>
              <span className="lg:hidden">{t.columns.tax} </span>
              {company.tax_id}
            </>
          )}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-muted">{t.workers(company.workers)}</span>
          {company.owed !== null && (
            <>
              <span className="font-semibold">{t.owes(money(company.owed))}</span>
              {company.late && <Tag bad>{t.late}</Tag>}
            </>
          )}
        </span>
      </button>
    </li>
  );
}

type Asking =
  | { what: 'edit' | 'remove' | 'enroll' }
  | { what: 'add' | 'pay' | 'annul' | 'informed'; deal: Deal }
  | { what: 'take'; deal: Deal; worker: Worker }
  | { what: 'charge'; deal: Deal; charge: Charge };

function Detail({ id, onBack }: { id: string; onBack: () => void }) {
  const [company, error, setCompany] = useLoad((signal) => companies.open(id, signal), id);
  const [asking, setAsking] = useState<Asking | null>(null);
  const close = () => setAsking(null);
  const done = (next: OpenCompany) => {
    setCompany(next);
    close();
  };
  return (
    <div className="grid gap-6">
      <Button look="plain" className="justify-self-start" onClick={onBack}>
        {t.back}
      </Button>
      <Loaded value={company} error={error}>
        {(shown) => (
          <>
            <header className="flex flex-wrap items-start justify-between gap-4">
              <div className="grid min-w-0 flex-1 basis-64 gap-1">
                <h2 className="text-3xl font-bold break-words">{shown.name}</h2>
                {shown.tax_id && <p className="text-muted">{t.ruc(shown.tax_id)}</p>}
                {shown.email && (
                  <a
                    href={`mailto:${shown.email}`}
                    className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold break-all underline"
                  >
                    {shown.email}
                  </a>
                )}
                {shown.phone && <p>{shown.phone}</p>}
                {shown.contacts.length > 0 && (
                  <ul className="mt-1 grid gap-1">
                    {shown.contacts.map((c, i) => (
                      <li key={i} className="break-words">
                        <b>{c.name}</b>
                        <span className="text-muted">
                          {[c.job, c.phone, c.email].filter(Boolean).map((x) => ` · ${x ?? ''}`)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex flex-wrap gap-3">
                <Button onClick={() => setAsking({ what: 'enroll' })}>{t.enroll}</Button>
                <Button look="plain" onClick={() => setAsking({ what: 'edit' })}>
                  {t.edit}
                </Button>
                {shown.deals.length === 0 && (
                  <Button look="plain" onClick={() => setAsking({ what: 'remove' })}>
                    {t.remove}
                  </Button>
                )}
              </div>
            </header>
            <Access company={shown} onChange={setCompany} />
            {shown.deals.length === 0 && <Empty>{t.none}</Empty>}
            {shown.deals.map((deal) => (
              <DealBlock key={deal.id} deal={deal} onAsk={setAsking} />
            ))}
            {asking?.what === 'edit' && <Edit company={shown} onDone={done} onClose={close} />}
            {asking?.what === 'remove' && (
              <Confirm
                title={t.removeAsk}
                detail={t.removeDetail}
                action={t.remove}
                onConfirm={async () => {
                  await companies.remove(id);
                  onBack();
                }}
                onClose={close}
              />
            )}
            {(asking?.what === 'enroll' || asking?.what === 'add') && (
              <EnrollWorkers
                company={shown}
                deal={asking.what === 'add' ? asking.deal : null}
                onSaved={setCompany}
                onClose={close}
              />
            )}
            {(asking?.what === 'pay' || asking?.what === 'annul') && (
              <Settle
                company={id}
                deal={asking.deal}
                action={asking.what}
                onDone={done}
                onClose={close}
              />
            )}
            {asking?.what === 'informed' && (
              <Confirm
                title={t.markAsk}
                detail={t.markDetail}
                action={t.markYes}
                onConfirm={async () => setCompany(await companies.informed(id, asking.deal.id))}
                onClose={close}
              />
            )}
            {asking?.what === 'charge' && (
              <Settle
                company={id}
                deal={asking.deal}
                charge={asking.charge}
                action="pay"
                onDone={done}
                onClose={close}
              />
            )}
            {asking?.what === 'take' && (
              <Confirm
                title={(asking.deal.charges ? m.leaveTitle : t.takeTitle)(fullName(asking.worker))}
                detail={asking.deal.charges ? m.leaveDetail : t.takeDetail}
                action={asking.deal.charges ? m.leave : t.take}
                onConfirm={async () =>
                  setCompany(await companies.take(id, asking.deal.id, asking.worker.id))
                }
                onClose={close}
              />
            )}
          </>
        )}
      </Loaded>
    </div>
  );
}

/** El enlace con el que la empresa mira cómo va su gente. */
function Access({
  company,
  onChange,
}: {
  company: OpenCompany;
  onChange: (next: OpenCompany) => void;
}) {
  const a = t.access;
  const [closing, setClosing] = useState(false);
  const [sent, setSent] = useState(false);
  const send = useSubmit(async () => {
    onChange(await companies.sendAccess(company.id));
    setSent(true);
  });
  const access = company.access ?? null;
  const problem = send.message ?? send.fields.email;
  return (
    <section className="border-line grid gap-3 border-t pt-6">
      <h3 className="text-2xl font-bold">{a.title}</h3>
      <p className="max-w-[70ch]">{a.detail}</p>
      {access && (
        <p className="text-muted">
          {access.open ? a.until(day(access.until)) : a.over(day(access.until))}{' '}
          {access.seen_at ? a.seen(day(access.seen_at)) : a.unseen}
        </p>
      )}
      <p role="status" className={sent ? 'text-ok font-semibold' : 'sr-only'}>
        {sent && a.sent}
      </p>
      {problem && <Notice>{problem}</Notice>}
      {company.email ? (
        <div className="flex flex-wrap gap-3">
          <Button look="plain" disabled={send.busy} onClick={send.run}>
            {access ? a.again : a.send}
          </Button>
          {access && (
            <Button look="plain" onClick={() => setClosing(true)}>
              {a.close}
            </Button>
          )}
        </div>
      ) : (
        <p className="text-muted">{a.noEmail}</p>
      )}
      {closing && (
        <Confirm
          title={a.closeAsk}
          detail={a.closeDetail}
          action={a.close}
          onConfirm={async () => {
            onChange(await companies.closeAccess(company.id));
            setSent(false);
          }}
          onClose={() => setClosing(false)}
        />
      )}
    </section>
  );
}

function DealBlock({ deal, onAsk }: { deal: Deal; onAsk: (asking: Asking) => void }) {
  const { status, workers } = deal;
  const live = status !== 'ANNULLED';
  const finished = workers.filter((w) => w.percent === 100).length;
  const uninformed = workers.filter((w) => w.informed === false && w.left_on === null).length;
  return (
    <section aria-label={deal.title} className="border-line grid gap-4 border-t pt-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 flex-1 basis-56 gap-1">
          <h3 className="text-2xl font-bold break-words">{deal.title}</h3>
          {deal.courses.length > 1 && (
            <p className="text-muted break-words">{texts.includes(deal.courses.join(', '))}</p>
          )}
          <p className="text-muted">{t.since(day(deal.at))}</p>
          {deal.paid_at && deal.method && (
            <p className="break-words">
              {t.paid(day(deal.paid_at), texts.operation(methods[deal.method], deal.reference))}
            </p>
          )}
          {status === 'OPEN' && deal.due_on && <p>{t.due(plainDay(deal.due_on), deal.late)}</p>}
          {deal.reason && <p className="break-words">{texts.reason(deal.reason)}</p>}
        </div>
        <div className="grid justify-items-start gap-1 sm:justify-items-end">
          <span className="text-xl font-bold">{money(deal.total)}</span>
          <Tag ok={status === 'PAID'} warn={status === 'OPEN'} bad={deal.late}>
            {deal.late ? t.late : t.status[status]}
          </Tag>
        </div>
      </div>
      {live && (
        <>
          <div className="flex flex-wrap gap-3">
            {status === 'OPEN' && deal.charges === null && (
              <Button
                aria-label={`${t.pay}: ${deal.title}`}
                onClick={() => onAsk({ what: 'pay', deal })}
              >
                {t.pay}
              </Button>
            )}
            <Button
              look="plain"
              aria-label={`${t.addWorkers}: ${deal.title}`}
              onClick={() => onAsk({ what: 'add', deal })}
            >
              {t.addWorkers}
            </Button>
            {workers.length > 0 && (
              <Button
                look="plain"
                aria-label={`${t.report}: ${deal.title}`}
                onClick={() => download(t.reportFile, report(workers))}
              >
                {t.report}
              </Button>
            )}
            <Button
              look="plain"
              aria-label={`${t.annul}: ${deal.title}`}
              onClick={() => onAsk({ what: 'annul', deal })}
            >
              {t.annul}
            </Button>
          </div>
          {deal.charges && (
            <Charges
              charges={deal.charges}
              onPay={(charge) => onAsk({ what: 'charge', deal, charge })}
            />
          )}
          <p className="font-semibold">
            {workers.length === 0 ? t.workers(0) : t.finished(finished, workers.length)}
          </p>
          {uninformed > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="text-muted">{t.uninformed(uninformed)}</span>
              <Button
                look="plain"
                aria-label={`${t.markInformed}: ${deal.title}`}
                onClick={() => onAsk({ what: 'informed', deal })}
              >
                {t.markInformed}
              </Button>
            </div>
          )}
          <ul className="divide-line divide-y">
            {workers.map((worker) => (
              <li key={worker.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3">
                <div className="grid min-w-0 flex-1 basis-56">
                  <span className="font-semibold break-words">{fullName(worker)}</span>
                  <span className="text-muted">
                    {worker.left_on
                      ? m.left(plainDay(worker.left_on))
                      : worker.last_seen
                        ? t.seen(day(worker.last_seen))
                        : t.never}
                  </span>
                </div>
                {worker.percent === null ? (
                  <span className="text-muted">{t.out}</span>
                ) : (
                  <div className="flex w-40 items-center gap-3">
                    <div className="flex-1">
                      <Bar label={fullName(worker)} value={worker.percent} max={100} />
                    </div>
                    <span className="font-semibold">{t.percent(worker.percent)}</span>
                  </div>
                )}
                {worker.left_on === null && (
                  <Button
                    look="plain"
                    aria-label={`${deal.charges ? m.leave : t.take}: ${fullName(worker)}`}
                    onClick={() => onAsk({ what: 'take', deal, worker })}
                  >
                    {deal.charges ? m.leave : t.take}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Los cobros al grupo, con quiénes van en cada uno. */
function Charges({ charges, onPay }: { charges: Charge[]; onPay: (charge: Charge) => void }) {
  return (
    <section className="grid gap-2">
      <h4 className="text-lg font-bold">{m.charges}</h4>
      <ul className="sheet divide-line divide-y">
        {charges.map((charge) => {
          const name = m.charge(charge.part, charge.parts);
          return (
            <li key={charge.id} className="grid gap-1 py-3">
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                <div className="grid min-w-0 flex-1 basis-56">
                  <span className="font-semibold">{name}</span>
                  <span>
                    {charge.status === 'PAID' && charge.paid_at && charge.method
                      ? t.paid(
                          day(charge.paid_at),
                          texts.operation(methods[charge.method], charge.reference),
                        )
                      : t.due(plainDay(charge.due_on), charge.late)}
                  </span>
                  {charge.opens.length > 0 && (
                    <span className="text-muted break-words">
                      {moduleTexts.opens(charge.opens)}
                    </span>
                  )}
                  {charge.reason && (
                    <span className="break-words">{texts.reason(charge.reason)}</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-bold tabular-nums">{money(charge.total)}</span>
                  <Tag
                    ok={charge.status === 'PAID'}
                    warn={charge.status === 'PENDING'}
                    bad={charge.late}
                  >
                    {charge.late ? t.late : m.status[charge.status]}
                  </Tag>
                  {charge.status === 'PENDING' && Number(charge.total) > 0 && (
                    <Button
                      look="plain"
                      aria-label={`${t.pay}: ${name}`}
                      onClick={() => onPay(charge)}
                    >
                      {t.pay}
                    </Button>
                  )}
                </div>
              </div>
              {charge.people.length > 0 && (
                <details>
                  <summary className="min-h-11 cursor-pointer content-center font-semibold">
                    {m.people(charge.people.length)}
                  </summary>
                  <ul className="grid gap-1 pb-2">
                    {charge.people.map((p) => (
                      <li key={p.id} className="flex justify-between gap-4">
                        <span className="min-w-0 break-words">{p.name}</span>
                        <span className="shrink-0 tabular-nums">{money(p.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Lo que la empresa pide: cómo va su gente. */
export const report = (workers: Worker[]) =>
  csv([
    [...t.reportHead],
    ...workers.map((w) => [
      w.last_name,
      w.first_name,
      w.email ?? w.code ?? '',
      w.percent === null ? t.out : String(w.percent),
      w.last_seen ? day(w.last_seen) : t.never,
    ]),
  ]);

function Edit({
  company,
  onDone,
  onClose,
}: {
  company: Company | null;
  onDone: (saved: OpenCompany) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<CompanyInput>({
    name: company?.name ?? '',
    tax_id: company?.tax_id ?? '',
    email: company?.email ?? '',
    phone: company?.phone ?? '',
    phone_country: phoneCountry(company?.phone, company?.phone_full),
    contacts: (company?.contacts ?? []).map((c) => ({
      name: c.name,
      job: c.job ?? '',
      email: c.email ?? '',
      phone: c.phone ?? '',
      phone_country: phoneCountry(c.phone, c.phone_full),
    })),
  });
  const form = useSubmit(async () => onDone(await companies.save(company?.id ?? null, draft)));
  const field = (
    name: 'name' | 'tax_id' | 'email',
    label: string,
    maxLength: number,
    more = {},
  ) => (
    <Field
      label={label}
      value={draft[name]}
      maxLength={maxLength}
      autoComplete="off"
      error={form.fields[name]}
      onChange={(e) => setDraft((now) => ({ ...now, [name]: e.target.value }))}
      {...more}
    />
  );
  return (
    <Dialog title={company ? t.editTitle : t.add} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        {form.message && <Notice>{form.message}</Notice>}
        {field('name', t.name, 160)}
        {field('tax_id', t.taxId, 14, { inputMode: 'numeric' })}
        {field('email', t.email, 254, { type: 'email' })}
        <PhoneField
          label={t.phone}
          value={draft.phone}
          country={draft.phone_country}
          error={form.fields.phone}
          onChange={(next) =>
            setDraft((now) => ({ ...now, phone: next.phone, phone_country: next.country }))
          }
        />
        <ContactRows
          title={t.contacts}
          detail={t.contactsDetail}
          rows={draft.contacts}
          errors={form.fields}
          onChange={(contacts) => setDraft((now) => ({ ...now, contacts }))}
        />
        <Buttons yes={t.save} busy={form.busy} onClose={onClose} />
      </form>
    </Dialog>
  );
}

/** La empresa pagó, o ya no va. */
function Settle({
  company,
  deal,
  charge,
  action,
  onDone,
  onClose,
}: {
  company: string;
  deal: Deal;
  /** Uno de sus cobros, si lo contrató por módulos. */
  charge?: Charge;
  action: 'pay' | 'annul';
  onDone: (next: OpenCompany) => void;
  onClose: () => void;
}) {
  const [method, setMethod] = useState('');
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const paying = action === 'pay';
  const form = useSubmit(async () => {
    if (charge) await sales.collect(charge.id, { method, reference });
    onDone(
      charge
        ? await companies.open(company, new AbortController().signal)
        : paying
          ? await companies.pay(company, deal.id, { method, reference })
          : await companies.annul(company, deal.id, reason),
    );
  });
  const problem = form.message ?? form.fields.deal ?? form.fields.due;
  return (
    <Dialog title={paying ? t.payTitle : t.annulTitle(deal.title)} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        <p>{paying ? t.payDetail(money((charge ?? deal).total)) : t.annulDetail}</p>
        {problem && <Notice>{problem}</Notice>}
        {paying ? (
          <>
            <Select
              label={texts.method}
              options={{ '': texts.chooseMethod, ...byHandHere() }}
              value={method}
              error={form.fields.method}
              onChange={(e) => setMethod(e.target.value)}
            />
            <Field
              label={texts.reference}
              value={reference}
              maxLength={40}
              autoComplete="off"
              error={form.fields.reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </>
        ) : (
          <TextArea
            label={texts.why}
            rows={3}
            maxLength={300}
            value={reason}
            error={form.fields.reason}
            onChange={(e) => setReason(e.target.value)}
          />
        )}
        <Buttons yes={paying ? t.pay : t.annulYes} busy={form.busy} onClose={onClose} />
      </form>
    </Dialog>
  );
}

function Buttons({ yes, busy, onClose }: { yes: string; busy: boolean; onClose: () => void }) {
  return (
    <div className="flex flex-wrap gap-3">
      <Button type="submit" disabled={busy}>
        {yes}
      </Button>
      <Cancel onClose={onClose}>{texts.cancel}</Cancel>
    </div>
  );
}
