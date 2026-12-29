import { useDeferredValue, useState } from 'react';

import { PageNote, PageTitle } from '../../ui/PageTitle';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Loaded } from '../../ui/Loaded';
import { Select } from '../../ui/Select';
import { useLoad } from '../../ui/useLoad';
import { texts as common } from '../texts';
import { audit } from './rolesApi';
import { texts } from './rolesTexts';

const t = texts.audit;
const when = (at: string) =>
  new Date(at).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' });

export function Audit() {
  const [filter, setFilter] = useState({ group: '', q: '', about: '', day: '' });
  const [page, setPage] = useState(1);
  const asked = useDeferredValue(filter);
  const [shown, error] = useLoad(
    (signal) => audit(asked, page, signal),
    JSON.stringify([asked, page]),
  );
  const change = (next: Partial<typeof filter>) => {
    setFilter({ ...filter, ...next });
    setPage(1);
  };
  const filtering = Object.values(filter).some((v) => v !== '');
  return (
    <section className="grid gap-6">
      <header className="grid gap-2">
        <PageTitle>{t.title}</PageTitle>
        <PageNote>{t.detail}</PageNote>
      </header>
      <div className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Field
          label={t.who}
          type="search"
          value={filter.q}
          maxLength={100}
          onChange={(e) => change({ q: e.target.value })}
        />
        <Field
          label={t.about}
          type="search"
          value={filter.about}
          maxLength={100}
          onChange={(e) => change({ about: e.target.value })}
        />
        <Select
          label={t.group}
          options={{ '': t.all, ...shown?.groups }}
          value={filter.group}
          onChange={(e) => change({ group: e.target.value })}
        />
        <Field
          label={t.day}
          type="date"
          value={filter.day}
          onChange={(e) => change({ day: e.target.value })}
        />
      </div>
      <Loaded value={shown} error={error}>
        {({ data, meta }) => (
          <>
            <p role="status" className="text-muted">
              {meta.total > 0 ? t.count(meta.total) : filtering ? t.noResults : t.empty}
              {filter.group === '' && filter.q === '' && filter.about === '' && ` ${t.sessions}`}
            </p>
            {data.length > 0 && (
              <ul className="sheet divide-line divide-y">
                {data.map((e) => (
                  <li key={e.id} className="grid gap-x-6 px-2 py-3 sm:grid-cols-[13rem_1fr]">
                    <time dateTime={e.at} className="text-muted tabular-nums">
                      {when(e.at)}
                    </time>
                    <p className="break-words">
                      <b className="font-semibold">{e.who}</b> {e.what}
                      {e.ip && (
                        <span className="text-muted block text-[0.9375rem] tabular-nums">
                          {t.ip} {e.ip}
                        </span>
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {meta.pages > 1 && (
              <nav aria-label={t.pages} className="flex flex-wrap items-center gap-3">
                <Button look="plain" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  {common.people.previous}
                </Button>
                <span>{common.people.page(page, meta.pages)}</span>
                <Button
                  look="plain"
                  disabled={page >= meta.pages}
                  onClick={() => setPage(page + 1)}
                >
                  {common.people.next}
                </Button>
              </nav>
            )}
          </>
        )}
      </Loaded>
    </section>
  );
}
