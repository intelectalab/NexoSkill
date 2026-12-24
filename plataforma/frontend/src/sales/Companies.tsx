import { useState } from 'react';

import { day, plainDay } from '../dates';
import { Tag } from '../participation/common';
import { Pager } from '../support/Tabs';
import { Bar } from '../ui/Bar';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { csv, download } from '../ui/csv';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import {
  companies,
  type Company,
  type CompanyInput,
  type CompanyRow,
  type Deal,
  money,
  type OpenCompany,
  type Worker,
} from './api';
import { EnrollWorkers } from './EnrollWorkers';
import { byHand, methods, texts } from './texts';

const t = texts.company;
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
  const [shown, error] = useLoad(
    (signal) => companies.list(query, page, signal),
    `${query}/${String(page)}`,
  );
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-muted max-w-prose text-lg">{t.about}</p>
        <Button onClick={() => setAdding(true)}>{t.add}</Button>
      </div>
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
              <p className="text-lg">{query.trim() === '' ? t.empty : t.noMatch}</p>
            ) : (
              <ul className="border-line divide-line divide-y border-y">
                {data.map((company) => (
                  <Row key={company.id} company={company} onOpen={() => onOpen(company.id)} />
                ))}
              </ul>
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

function Row({ company, onOpen }: { company: CompanyRow; onOpen: () => void }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div className="grid min-w-0 flex-1 basis-56 gap-1">
        <h2 className="text-xl font-bold break-words">{company.name}</h2>
        <p className="text-muted">{t.workers(company.workers)}</p>
      </div>
      {company.owed !== null && (
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{t.owes(money(company.owed))}</span>
          {company.late && <Tag warn>{t.late}</Tag>}
        </span>
      )}
      <Button look="plain" aria-label={`${t.see}: ${company.name}`} onClick={onOpen}>
        {t.see}
      </Button>
    </li>
  );
}

type Asking =
  | { what: 'edit' | 'remove' | 'enroll' }
  | { what: 'add' | 'pay' | 'annul'; deal: Deal }
  | { what: 'take'; deal: Deal; worker: Worker };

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
                {shown.contact && <p className="break-words">{shown.contact}</p>}
                {shown.email && (
                  <a
                    href={`mailto:${shown.email}`}
                    className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold break-all underline"
                  >
                    {shown.email}
                  </a>
                )}
                {shown.phone && <p>{shown.phone}</p>}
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
            {shown.deals.length === 0 && <p className="text-lg">{t.none}</p>}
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
            {asking?.what === 'take' && (
              <Confirm
                title={t.takeTitle(fullName(asking.worker))}
                detail={t.takeDetail}
                action={t.take}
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

function DealBlock({ deal, onAsk }: { deal: Deal; onAsk: (asking: Asking) => void }) {
  const { status, workers } = deal;
  const live = status !== 'ANNULLED';
  const finished = workers.filter((w) => w.percent === 100).length;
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
          <Tag warn={status === 'OPEN'}>{deal.late ? t.late : t.status[status]}</Tag>
        </div>
      </div>
      {live && (
        <>
          <div className="flex flex-wrap gap-3">
            {status === 'OPEN' && (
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
          <p className="font-semibold">
            {workers.length === 0 ? t.workers(0) : t.finished(finished, workers.length)}
          </p>
          <ul className="divide-line divide-y">
            {workers.map((worker) => (
              <li key={worker.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3">
                <div className="grid min-w-0 flex-1 basis-56">
                  <span className="font-semibold break-words">{fullName(worker)}</span>
                  <span className="text-muted">
                    {worker.last_seen ? t.seen(day(worker.last_seen)) : t.never}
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
                <Button
                  look="plain"
                  aria-label={`${t.take}: ${fullName(worker)}`}
                  onClick={() => onAsk({ what: 'take', deal, worker })}
                >
                  {t.take}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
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
    contact: company?.contact ?? '',
    email: company?.email ?? '',
    phone: company?.phone ?? '',
  });
  const form = useSubmit(async () => onDone(await companies.save(company?.id ?? null, draft)));
  const field = (name: keyof CompanyInput, label: string, maxLength: number, more = {}) => (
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
        {field('contact', t.contact, 120)}
        {field('email', t.email, 254, { type: 'email' })}
        {field('phone', t.phone, 20, { type: 'tel' })}
        <Buttons yes={t.save} busy={form.busy} onClose={onClose} />
      </form>
    </Dialog>
  );
}

/** La empresa pagó, o ya no va. */
function Settle({
  company,
  deal,
  action,
  onDone,
  onClose,
}: {
  company: string;
  deal: Deal;
  action: 'pay' | 'annul';
  onDone: (next: OpenCompany) => void;
  onClose: () => void;
}) {
  const [method, setMethod] = useState('');
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const paying = action === 'pay';
  const form = useSubmit(async () =>
    onDone(
      paying
        ? await companies.pay(company, deal.id, { method, reference })
        : await companies.annul(company, deal.id, reason),
    ),
  );
  const problem = form.message ?? form.fields.deal;
  return (
    <Dialog title={paying ? t.payTitle : t.annulTitle(deal.title)} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        <p>{paying ? t.payDetail(money(deal.total)) : t.annulDetail}</p>
        {problem && <Notice>{problem}</Notice>}
        {paying ? (
          <>
            <Select
              label={texts.method}
              options={{ '': texts.chooseMethod, ...byHand }}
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
      <Button look="plain" onClick={onClose}>
        {texts.cancel}
      </Button>
    </div>
  );
}
