import { useDeferredValue, useState } from 'react';

import { PageTitle } from '../ui/PageTitle';
import { amount, states } from '../billing/texts';
import { isNear, Usage } from '../billing/Usage';
import { dayOf, plainDay } from '../dates';
import { Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { csv, download } from '../ui/csv';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { type Client, plansApi } from './plansApi';
import { plansTexts } from './plansTexts';

const t = plansTexts.use;
type Show = 'all' | 'near' | 'late';

const isLate = ({ plan }: Client) =>
  plan !== null &&
  (['LATE', 'READ_ONLY', 'ENDED'].includes(plan.state) ||
    (plan.ends_on !== null && plan.ends_on <= dayOf(new Date(Date.now() + 7 * 86_400_000))));
const near = (c: Client) => isNear(c.students) || isNear(c.storage_mb);

/** Lo que usa cada institución, y a quién le falta poco. */
export function Clients() {
  const [data, error] = useLoad(plansApi.clients, 'clients');
  const [show, setShow] = useState<Show>('all');
  const [q, setQ] = useState('');
  const search = useDeferredValue(q.trim().toLowerCase());
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <PageTitle>{t.title}</PageTitle>
      <Loaded value={data} error={error}>
        {(all) => {
          const groups = { all, near: all.filter(near), late: all.filter(isLate) };
          const found = groups[show].filter((c) =>
            `${c.name} ${c.plan?.name ?? ''}`.toLowerCase().includes(search),
          );
          const total = (of: (c: Client) => number) => all.reduce((sum, c) => sum + of(c), 0);
          return (
            <>
              <Figures
                list={[
                  [
                    amount(
                      'STUDENTS',
                      total((c) => c.students.used),
                    ),
                    t.students,
                  ],
                  [
                    amount(
                      'STORAGE_MB',
                      total((c) => c.storage_mb.used),
                    ),
                    t.files,
                  ],
                ]}
              />
              <Filters
                label={t.show}
                options={(['all', 'near', 'late'] as const).map((k) => [k, t[k], groups[k].length])}
                value={show}
                onChange={setShow}
                q={q}
                onSearch={setQ}
                onExcel={() =>
                  download(
                    'uso-y-consumo.csv',
                    csv([
                      [t.institution, plansTexts.client.plan, t.state, t.students, t.files, t.seen],
                      ...found.map((c) => [
                        c.name,
                        c.plan?.name ?? plansTexts.noPlan,
                        c.plan ? states[c.plan.state] : '',
                        String(c.students.used),
                        amount('STORAGE_MB', c.storage_mb.used),
                        c.last_seen_at?.slice(0, 10) ?? '',
                      ]),
                    ]),
                  )
                }
              />
              {found.length === 0 && <p className="text-muted">{plansTexts.noOne}</p>}
              <ul className="sheet divide-line divide-y">
                {found.map((c) => (
                  <li
                    key={c.id}
                    className="grid gap-x-8 gap-y-3 py-4 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]"
                  >
                    <span className="grid content-start justify-items-start gap-1">
                      <Link
                        to={`/uso/${c.id}`}
                        className="text-brand-ink text-lg font-semibold break-words underline"
                      >
                        {c.name}
                      </Link>
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-muted">{c.plan?.name ?? plansTexts.noPlan}</span>
                        {c.suspended ? (
                          <Tag bad>{plansTexts.suspended}</Tag>
                        ) : (
                          c.plan && (
                            <Tag ok={c.plan.state === 'ACTIVE'} warn={isLate(c)}>
                              {states[c.plan.state]}
                              {c.plan.ends_on && `, ${plainDay(c.plan.ends_on)}`}
                            </Tag>
                          )
                        )}
                      </span>
                    </span>
                    <Usage of={{ key: 'STUDENTS', ...c.students }} name={t.students} />
                    <Usage of={{ key: 'STORAGE_MB', ...c.storage_mb }} name={t.files} />
                    <span className="grid content-start">
                      <span className="font-semibold">{t.seen}</span>
                      <span>
                        {c.last_seen_at === null ? t.never : plainDay(c.last_seen_at.slice(0, 10))}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          );
        }}
      </Loaded>
    </section>
  );
}

export function Figures({ list }: { list: [value: string, name: string][] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
      {list.map(([value, name]) => (
        <div
          key={name}
          className="border-line bg-surface flex flex-col-reverse justify-end rounded-2xl border px-5 py-4 sm:min-w-44"
        >
          <dt>{name}</dt>
          <dd className="text-2xl font-bold tabular-nums sm:text-3xl">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Filters<K extends string>({
  label,
  options,
  value,
  onChange,
  q,
  onSearch,
  onExcel,
}: {
  label: string;
  options: (readonly [key: K, name: string, count: number])[];
  value: K;
  onChange: (key: K) => void;
  q: string;
  onSearch: (q: string) => void;
  onExcel: () => void;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {options.map(([key, name, count]) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === value}
            onClick={() => onChange(key)}
            className="bg-soft aria-pressed:bg-side aria-pressed:text-side-ink rounded-button min-h-11 px-4 font-semibold"
          >
            {name} <span className="font-normal tabular-nums">{count}</span>
          </button>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 items-end gap-3 sm:max-w-md">
        <div className="min-w-0 flex-1">
          <Field
            label={plansTexts.search}
            type="search"
            value={q}
            onChange={(e) => onSearch(e.target.value)}
          />
        </div>
        <Button look="plain" onClick={onExcel}>
          {plansTexts.excel}
        </Button>
      </div>
    </div>
  );
}
