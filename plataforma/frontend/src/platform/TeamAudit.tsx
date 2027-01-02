import { Empty } from '../ui/Empty';
import { useDeferredValue, useState } from 'react';

import { PageNote, PageTitle } from '../ui/PageTitle';
import { soon } from '../dates';
import { soles } from '../leads/look';
import { Pager } from '../support/Tabs';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { clientsApi, type TeamAction } from './clientsApi';
import { clientsTexts } from './clientsTexts';

const t = clientsTexts.audit;

const said = (a: TeamAction) =>
  [
    t.actions[a.action] ?? t.other,
    a.plan,
    a.amount !== null && soles(String(a.amount)),
    a.count !== null && a.count.toLocaleString('es-PE'),
    a.reason,
    a.from != null && a.to != null && `de ${String(a.from)} % a ${String(a.to)} %`,
  ]
    .filter(Boolean)
    .join(', ');

export function TeamAudit() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const search = useDeferredValue(q.trim());
  const [data, error] = useLoad(
    (signal) => clientsApi.audit(search, page, signal),
    `${String(page)} ${search}`,
  );
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className="grid gap-1">
        <PageTitle>{t.title}</PageTitle>
        <PageNote>{t.about}</PageNote>
      </header>
      <div className="sm:max-w-sm">
        <Field
          label={t.search}
          type="search"
          value={q}
          maxLength={100}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
      </div>
      <Loaded value={data} error={error}>
        {({ data: actions, meta }) => (
          <>
            {actions.length === 0 && <Empty>{t.none}</Empty>}
            <ul className="sheet divide-line divide-y">
              {actions.map((a) => (
                <li
                  key={a.id}
                  className="grid gap-x-6 gap-y-0.5 py-3 sm:grid-cols-[11rem_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.6fr)]"
                >
                  <span className="text-muted">{soon(a.at)}</span>
                  <strong className="break-words">{a.by}</strong>
                  <span className="break-words">{a.institution || t.everyone}</span>
                  <span className="break-words">{said(a)}</span>
                </li>
              ))}
            </ul>
            <Pager page={meta.page} pages={meta.pages} onChange={setPage} />
          </>
        )}
      </Loaded>
    </section>
  );
}
