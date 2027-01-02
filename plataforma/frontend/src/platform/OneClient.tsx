import { useState } from 'react';

import { amount, countedName, methods, periods, states, texts as billing } from '../billing/texts';
import { StudentMonths } from '../billing/StudentMonths';
import { Usage } from '../billing/Usage';
import { day, plainDay } from '../dates';
import { soles } from '../leads/look';
import { Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import type { Admin } from './api';
import { GrantForm, PayForm, PutPlan, VoidForm } from './ClientForms';
import { type OneClient as ClientData, type PlanKey, plansApi } from './plansApi';
import { offersTexts } from './offersTexts';
import { plansTexts } from './plansTexts';
import { Cut } from '../ui/Cut';

const t = plansTexts.client;
type Open = { what: 'pay' | 'put' | 'grant' } | { what: 'void' | 'remove'; id: string };

/** Los nombres de lo que limita un plan. Quien no ve los planes recibe los de lo que se cuenta. */
const COUNTED: PlanKey[] = (
  [
    ['STUDENTS', 'Alumnos'],
    ['TEACHERS', 'Docentes'],
    ['COURSES', 'Cursos'],
    ['QUESTIONS', 'Preguntas'],
    ['STORAGE_MB', 'Espacio'],
    ['EXAM_AT_ONCE', 'Rinden un examen a la vez'],
  ] as const
).map(([key, name]) => ({ key, name, kind: 'COUNT' }));

/** El plan de una institución: qué usa, qué pagó y qué se le concedió. */
export function OneClient({
  id,
  admin,
  inside = false,
}: {
  id: string;
  admin: Admin;
  /** Dentro de la ficha del cliente, que ya dice de quién es. */
  inside?: boolean;
}) {
  const [data, error, setData] = useLoad(plansApi.client(id), id);
  const plans = admin.permissions.includes('plans');
  const bills = admin.permissions.includes('billing');
  const [keys] = useLoad(
    (signal) =>
      plans || bills ? plansApi.all(signal).then((list) => list.keys) : Promise.resolve(COUNTED),
    'keys',
  );
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const saved = (next: ClientData) => {
    setData(next);
    close();
  };
  const nameOf = (key: string) => (keys ?? COUNTED).find((k) => k.key === key)?.name ?? key;
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {!inside && (
        <Link to="/uso" className="text-brand-ink justify-self-start font-semibold underline">
          {t.back}
        </Link>
      )}
      <Loaded value={data} error={error}>
        {(client) => {
          const form = { client, onSaved: saved, onClose: close };
          const last = client.payments.find((p) => p.voided_at === null)?.id;
          return (
            <>
              <header className="grid gap-1" hidden={inside}>
                <h1 className="flex flex-wrap items-center gap-3 text-4xl font-bold break-words">
                  {client.name}
                  {client.status === 'SUSPENDED' && <Tag bad>{plansTexts.suspended}</Tag>}
                </h1>
                <p className="text-muted">{t.since(day(client.created_at))}</p>
              </header>
              <section className="border-line bg-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-6">
                {client.plan ? (
                  <div className="grid gap-1">
                    <p className="flex flex-wrap items-center gap-3">
                      <strong className="text-2xl">{billing.plan(client.plan.name)}</strong>
                      <Tag
                        ok={client.plan.state === 'ACTIVE'}
                        warn={client.plan.state === 'LATE'}
                        bad={['READ_ONLY', 'ENDED'].includes(client.plan.state)}
                      >
                        {states[client.plan.state]}
                      </Tag>
                    </p>
                    <p>
                      {!client.plan.trial &&
                        `${soles(String(client.plan.price))} ${periods[client.plan.period].toLowerCase()}. `}
                      {client.plan.ends_on ? t.until(client.plan.ends_on) : t.open}
                    </p>
                    {client.plan.next_on && (
                      <p className="text-warn font-semibold">{t.announced(client.plan.next_on)}</p>
                    )}
                  </div>
                ) : (
                  <p className="text-muted">{t.none}</p>
                )}
                <div className="flex flex-wrap gap-3">
                  {bills && <Button onClick={() => setOpen({ what: 'pay' })}>{t.register}</Button>}
                  {plans && (
                    <Button look="plain" onClick={() => setOpen({ what: 'put' })}>
                      {client.plan ? t.change : t.put}
                    </Button>
                  )}
                </div>
              </section>
              <section className="grid gap-4">
                <h2 className="text-2xl font-bold">{t.usage}</h2>
                <ul className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
                  {client.usage.map((of) => (
                    <li key={of.key}>
                      <Usage of={of} name={countedName({ key: of.key, name: nameOf(of.key) })} />
                    </li>
                  ))}
                </ul>
                {!!client.student_files_mb && (
                  <p className="text-muted">
                    {billing.apart(amount('STORAGE_MB', client.student_files_mb))}
                  </p>
                )}
              </section>
              <StudentMonths
                months={client.months ?? []}
                sheet={bills ? (month) => plansApi.sheet(client.id, month) : null}
              />
              {client.plan && (
                <section className="grid gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-2xl font-bold">{t.grants}</h2>
                      <p className="text-muted">{t.grantsAbout}</p>
                    </div>
                    {plans && keys && (
                      <Button look="plain" onClick={() => setOpen({ what: 'grant' })}>
                        {t.grant}
                      </Button>
                    )}
                  </div>
                  {client.overrides.length === 0 ? (
                    <p className="text-muted">{t.noGrants}</p>
                  ) : (
                    <ul className="sheet divide-line divide-y">
                      {client.overrides.map((o) => (
                        <li
                          key={o.id}
                          className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3"
                        >
                          <span className="grid min-w-0">
                            <strong>
                              {nameOf(o.key)}: {amount(o.key, o.value)}
                            </strong>
                            <span className="text-muted break-words">
                              {o.reason}. {t.by(o.by)}
                              {o.until && `. ${t.until(o.until)}`}
                            </span>
                          </span>
                          {plans && (
                            <Button
                              look="plain"
                              aria-label={`${t.remove}: ${nameOf(o.key)}`}
                              onClick={() => setOpen({ what: 'remove', id: o.id })}
                            >
                              {t.remove}
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
              <section className="grid gap-4">
                <h2 className="text-2xl font-bold">{t.payments}</h2>
                <Cut shown={client.payments.length} total={client.payments_total} last />
                {client.payments.length === 0 ? (
                  <p className="text-muted">{t.noPayments}</p>
                ) : (
                  <ul className="sheet divide-line divide-y">
                    {client.payments.map((p) => (
                      <li
                        key={p.id}
                        className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3"
                      >
                        <span className="grid min-w-0">
                          <strong>
                            {billing.plan(p.plan_name)}, {soles(String(p.amount))}
                          </strong>
                          <span className="text-muted">
                            {billing.covers(p.covers_from, p.covers_to)}
                          </span>
                          <span className="text-muted break-words">
                            {plainDay(p.paid_on)}. {methods[p.method]}.{' '}
                            {billing.operation(p.reference)}. {t.by(p.by)}
                          </span>
                          {p.coupon_code && (
                            <span className="text-muted">
                              {offersTexts.coupons.used(p.coupon_code, p.percent_off ?? 0)}
                            </span>
                          )}
                          {p.voided_at && (
                            <span className="text-bad font-semibold break-words">
                              {t.voided(p.void_reason ?? '')}
                            </span>
                          )}
                        </span>
                        {bills && p.id === last && (
                          <Button look="plain" onClick={() => setOpen({ what: 'void', id: p.id })}>
                            {t.void}
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              {open?.what === 'pay' && <PayForm {...form} />}
              {open?.what === 'put' && <PutPlan {...form} />}
              {open?.what === 'grant' && keys && <GrantForm {...form} keys={keys} />}
              {open?.what === 'void' && <VoidForm {...form} payment={open.id} />}
              {open?.what === 'remove' && (
                <Confirm
                  title={t.removeAsk}
                  detail={t.removeAbout}
                  action={t.remove}
                  onConfirm={async () => setData(await plansApi.removeGrant(id, open.id))}
                  onClose={close}
                />
              )}
            </>
          );
        }}
      </Loaded>
    </section>
  );
}
