import { Empty } from '../ui/Empty';
import { useDeferredValue, useState } from 'react';

import { PageTitle } from '../ui/PageTitle';
import { methods } from '../billing/texts';
import { briefDay } from '../dates';
import { soles } from '../leads/look';
import { Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { csv, download } from '../ui/csv';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { Figures, Filters } from './Clients';
import { PayForm } from './ClientForms';
import { type Client, plansApi } from './plansApi';
import { plansTexts } from './plansTexts';
import { Cut } from '../ui/Cut';

const t = plansTexts.money;

interface Row {
  id: string;
  client: string;
  name: string;
  plan: string;
  on: string;
  amount: number;
  method: string;
  state: 'late' | 'paid' | 'void';
}

/** Lo que pagan las instituciones y lo que falta cobrar. */
export function Money() {
  const [version, setVersion] = useState(0);
  const [data, error] = useLoad(plansApi.money, String(version));
  const [show, setShow] = useState<'all' | 'late' | 'paid'>('all');
  const [q, setQ] = useState('');
  const [paying, setPaying] = useState<Client | null>(null);
  const search = useDeferredValue(q.trim().toLowerCase());
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <PageTitle>{t.title}</PageTitle>
      <Loaded value={data} error={error}>
        {(money) => {
          const late = money.late.map((c): Row => ({
            id: c.id,
            client: c.id,
            name: c.name,
            plan: c.plan?.name ?? '',
            on: c.plan?.ends_on ?? '',
            amount: c.plan?.price ?? 0,
            method: '',
            state: 'late',
          }));
          const paid = money.payments.map((p): Row => ({
            id: p.id,
            client: p.tenant_id,
            name: p.client,
            plan: p.plan_name,
            on: p.paid_on,
            amount: p.amount,
            method: methods[p.method],
            state: p.voided_at ? 'void' : 'paid',
          }));
          const groups = {
            all: [...late, ...paid],
            late,
            paid: paid.filter((r) => r.state === 'paid'),
          };
          const found = groups[show].filter((r) =>
            `${r.name} ${r.plan} ${r.method}`.toLowerCase().includes(search),
          );
          const said = { late: t.isLate, paid: t.isPaid, void: t.isVoid };
          return (
            <>
              <Figures
                list={[
                  [soles(String(money.monthly)), t.monthly],
                  [soles(String(money.yearly)), t.yearly],
                  ...(money.per_client === null
                    ? []
                    : [[soles(String(money.per_client)), t.each] as [string, string]]),
                  [soles(String(money.overdue)), t.overdue],
                ]}
              />
              <Filters
                label={t.show}
                options={(['all', 'late', 'paid'] as const).map((k) => [k, t[k], groups[k].length])}
                value={show}
                onChange={setShow}
                q={q}
                onSearch={setQ}
                onExcel={() =>
                  download(
                    'cobros.csv',
                    csv([
                      [t.institution, t.plan, t.date, t.amount, t.method, t.state],
                      ...found.map((r) => [
                        r.name,
                        r.plan,
                        r.on,
                        r.amount.toFixed(2),
                        r.method,
                        said[r.state],
                      ]),
                    ]),
                  )
                }
              />
              {groups.all.length === 0 ? (
                <Empty>{t.none}</Empty>
              ) : (
                found.length === 0 && <p className="text-muted">{plansTexts.noOne}</p>
              )}
              <Cut shown={money.payments.length} total={money.payments_total} last />
              <ul className="sheet divide-line divide-y">
                {found.map((r) => (
                  <li
                    key={r.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_7rem_7rem_minmax(0,1fr)_7rem_11rem]"
                  >
                    <Link
                      to={`/uso/${r.client}`}
                      className="text-brand-ink font-semibold break-words underline"
                    >
                      {r.name}
                    </Link>
                    <span className="max-sm:row-start-2">{r.plan}</span>
                    <span className="text-muted max-sm:row-start-3">{r.on && briefDay(r.on)}</span>
                    <strong className="tabular-nums max-sm:col-start-2 max-sm:row-start-1">
                      {soles(String(r.amount))}
                    </strong>
                    <span className="max-sm:col-start-2 max-sm:row-start-3 max-sm:text-right">
                      {r.method}
                    </span>
                    <span className="max-sm:col-start-2 max-sm:row-start-2 max-sm:text-right">
                      <Tag ok={r.state === 'paid'} warn={r.state !== 'paid'}>
                        {said[r.state]}
                      </Tag>
                    </span>
                    {r.state === 'late' && (
                      <Button
                        className="max-sm:col-span-2"
                        aria-label={t.registerTo(r.name)}
                        onClick={() => setPaying(money.late.find((c) => c.id === r.id) ?? null)}
                      >
                        {t.register}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              {paying && (
                <PayForm
                  client={paying}
                  onSaved={() => {
                    setPaying(null);
                    setVersion((n) => n + 1);
                  }}
                  onClose={() => setPaying(null)}
                />
              )}
            </>
          );
        }}
      </Loaded>
    </section>
  );
}
