import { useDeferredValue, useState } from 'react';

import { isNear } from '../billing/Usage';
import { briefDay, dayOf } from '../dates';
import { soles } from '../leads/look';
import { Button } from '../ui/Button';
import { csv, download } from '../ui/csv';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { Figures, Filters } from './Clients';
import { clientsApi, type Health, type KeptClient } from './clientsApi';
import { clientsTexts, daysTo } from './clientsTexts';
import { InstitutionForm } from './InstitutionForm';
import { plansTexts } from './plansTexts';
import { isByPath, useOpening } from '../router';

const t = clientsTexts.list;
type Show = 'all' | 'risk' | 'watch' | 'trial' | 'late' | 'near';

export const monthly = ({ plan }: KeptClient) =>
  plan === null || plan.trial || !['ACTIVE', 'LATE'].includes(plan.state)
    ? 0
    : plan.price / (plan.period === 'YEAR' ? 12 : plan.period === 'MONTH' ? 1 : cycleMonths(plan));
const cycleMonths = (plan: { started_on: string; ends_on: string | null }) =>
  plan.ends_on === null
    ? 1
    : Math.max(
        1,
        Math.round((Date.parse(plan.ends_on) - Date.parse(plan.started_on)) / 86_400_000 / 30),
      );
/** Renueva, o termina su prueba, en los próximos 30 días. */
export const renewsSoon = (c: KeptClient) =>
  !c.suspended &&
  c.plan?.ends_on != null &&
  daysTo(c.plan.ends_on) >= 0 &&
  daysTo(c.plan.ends_on) < 30;
export const why = (c: KeptClient) => c.reasons.map((r) => clientsTexts.reasons[r](c));

const tones: Record<Health, string> = {
  GOOD: 'bg-ok-soft text-ok',
  WATCH: 'bg-warn-soft text-warn',
  RISK: 'bg-bad-soft text-bad',
};
export function HealthTag({ health }: { health: Health }) {
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-[15px] font-semibold ${tones[health]}`}>
      {clientsTexts.health[health]}
    </span>
  );
}

/** Las instituciones que ya son clientes: cómo está cada una y qué sigue con ella. */
export function ClientList({ creates }: { creates: boolean }) {
  const [version, setVersion] = useState(0);
  const [data, error] = useLoad(clientsApi.all, String(version));
  const [show, setShow] = useState<Show>('all');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const search = useDeferredValue(q.trim().toLowerCase());
  useOpening(creates, () => setAdding(true));
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="text-4xl font-bold">{t.title}</h1>
          <p className="text-muted text-lg">{t.about}</p>
        </div>
        {creates && <Button onClick={() => setAdding(true)}>{t.add}</Button>}
      </header>
      <Loaded value={data} error={error}>
        {(all) => {
          const groups: Record<Show, KeptClient[]> = {
            all,
            risk: all.filter((c) => c.health === 'RISK'),
            watch: all.filter((c) => c.health === 'WATCH'),
            trial: all.filter((c) => !c.suspended && c.plan?.trial === true),
            late: all.filter((c) => c.reasons.includes('LATE')),
            near: all.filter((c) => isNear(c.students) || isNear(c.storage_mb)),
          };
          const found = groups[show].filter((c) =>
            [c.name, c.plan?.name, c.owner, ...c.tags].join(' ').toLowerCase().includes(search),
          );
          return (
            <>
              <Figures
                list={[
                  [String(all.filter((c) => !c.suspended).length), t.active],
                  [soles(all.reduce((sum, c) => sum + monthly(c), 0).toFixed(2)), t.monthly],
                  [String(groups.risk.length), t.risk],
                  [String(all.filter(renewsSoon).length), t.renew],
                ]}
              />
              <Filters
                label={t.show}
                options={(['all', 'risk', 'watch', 'trial', 'late', 'near'] as const).map((k) => [
                  k,
                  t[k],
                  groups[k].length,
                ])}
                value={show}
                onChange={setShow}
                q={q}
                onSearch={setQ}
                onExcel={() =>
                  download(
                    'clientes.csv',
                    csv([
                      [t.client, t.health, t.why, t.plan, t.students, t.renews, t.amount, t.owner],
                      ...found.map((c) => [
                        c.name,
                        clientsTexts.health[c.health],
                        why(c).join('. '),
                        c.plan?.name ?? plansTexts.noPlan,
                        String(c.students.used),
                        c.plan?.ends_on ?? '',
                        c.plan ? String(c.plan.price) : '',
                        c.owner ?? '',
                      ]),
                    ]),
                  )
                }
              />
              {found.length === 0 && <p className="text-muted">{plansTexts.noOne}</p>}
              <ul className="divide-line border-line divide-y border-y">
                {found.map((c) => (
                  <li
                    key={c.id}
                    className="grid gap-x-6 gap-y-2 py-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,.8fr)_minmax(0,1.2fr)]"
                  >
                    <span className="grid content-start justify-items-start gap-0.5">
                      <Link
                        to={`/clientes/${c.id}`}
                        className="text-brand-ink text-lg font-semibold break-words underline"
                      >
                        {c.name}
                      </Link>
                      {c.owner && <span className="text-muted">{c.owner}</span>}
                    </span>
                    <span className="grid content-start justify-items-start gap-1">
                      <HealthTag health={c.health} />
                      <span className="text-muted">{why(c)[0] ?? clientsTexts.fine}</span>
                    </span>
                    <span className="grid content-start">
                      <span>{c.plan?.name ?? plansTexts.noPlan}</span>
                      <span className="text-muted">{t.of(c.students.used, c.students.limit)}</span>
                    </span>
                    <span className="grid content-start">
                      <span className="text-muted lg:sr-only">{t.renews}</span>
                      {c.suspended || !c.plan?.ends_on ? (
                        <span className="text-muted">{t.noDate}</span>
                      ) : (
                        <>
                          <span>{briefDay(c.plan.ends_on)}</span>
                          {!c.plan.trial && (
                            <span className="text-muted">{soles(String(c.plan.price))}</span>
                          )}
                        </>
                      )}
                    </span>
                    <span className="grid content-start">
                      {c.next ? (
                        <>
                          <span className="break-words">{c.next.title}</span>
                          <span
                            className={
                              c.next.on < dayOf() ? 'text-bad font-semibold' : 'text-muted'
                            }
                          >
                            {briefDay(c.next.on)}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted">{t.noTasks}</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          );
        }}
      </Loaded>
      {adding && (
        <InstitutionForm
          institution={null}
          domain={location.hostname.replace(/^admin\./, '')}
          byPath={isByPath()}
          onSaved={() => {
            setAdding(false);
            setVersion((n) => n + 1);
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </section>
  );
}
