import { Search, SlidersHorizontal } from 'lucide-react';
import { PageTitle } from '../ui/PageTitle';
import { useDeferredValue, useState } from 'react';

import { countryNames } from '../countries';
import { hrefOf, navigate, useOpening, usePath } from '../router';
import { Pager } from '../support/Tabs';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { texts as listTexts } from '../ui/listTexts';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { TextFiles } from '../ui/text/place';
import { useLoad } from '../ui/useLoad';
import { Agenda } from './Agenda';
import type { CrmSetup, Filters, Lead, LeadsApi } from './api';
import { Board } from './Board';
import { Campaigns, campaignTexts, Phones } from './Campaigns';
import { LeadCard, type MakeClient } from './LeadCard';

import { List } from './List';
import { Lost } from './Lost';
import { monthName, Pick, soles } from './look';
import { Outlook } from './Outlook';
import { OwnFieldsDialog } from '../institution/people/OwnFieldsDialog';
import { useMay } from '../permissions';
import { Add, Import, SaveView, Stages } from './Panels';
import { texts as t, type Whose } from './texts';

type Look = keyof typeof t.looks;
type Showing = 'campaign' | 'phones' | 'add' | 'import' | 'stages' | 'view' | 'unview' | 'fields';
const action =
  'rounded-button border-line hover:bg-soft inline-flex min-h-12 items-center border-2 px-6 font-semibold no-underline';
const same = (a: Filters, b: Filters) => {
  const clean = (f: Filters) =>
    JSON.stringify(
      Object.entries(f)
        .filter(([, v]) => v)
        .sort(),
    );
  return clean(a) === clean(b);
};

/** Las personas interesadas: en un tablero, una lista, por fecha y cuánto se espera de ellas. */
export function Leads({
  api,
  whose,
  title,
  makeClient = null,
}: {
  api: LeadsApi;
  whose: Whose;
  /** Nulo si ya lo pone quien la muestra. */
  title: string | null;
  makeClient?: MakeClient | null;
}) {
  const path = usePath();
  const openId = path.startsWith(`${api.path}/`) ? path.slice(api.path.length + 1) : null;
  const words = t.words[whose];
  const [look, setLook] = useState<Look>('board');
  const [filters, setFilters] = useState<Filters>({});
  const [q, setQ] = useState('');
  const search = useDeferredValue(q.trim());
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState({ by: '', down: false });
  const [changes, setChanges] = useState(0);
  const [showing, setShowing] = useState<Showing | null>(null);
  useOpening(true, () => setShowing('add'));
  /** El primero de todos: su ficha señala qué datos mueven el tablero. */
  const [firstId, setFirstId] = useState<string | null>(null);
  const [losing, setLosing] = useState<{ lead: Lead; stage: string } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const setsFields = useMay('institution.manage');
  const [setup, setupError, setSetup] = useLoad((s) => api.setup(s), String(changes));

  const wanted: Filters = { ...filters, ...(search && { q: search }) };
  const key = `${look}/${JSON.stringify(wanted)}/${String(changes)}`;
  const [shown, error, setShown] = useLoad(
    async (signal) => {
      switch (look) {
        case 'board':
          return { look, data: await api.board(wanted, signal) } as const;
        case 'list':
          return { look, data: await api.list(wanted, page, signal, sort) } as const;
        case 'calendar':
          return { look, data: await api.agenda(wanted, signal) } as const;
        case 'forecast':
          return { look, data: await api.forecast(wanted, signal) } as const;
      }
    },
    `${key}/${look === 'list' ? `${String(page)}/${sort.by}/${String(sort.down)}` : ''}`,
  );

  const nobody =
    same(wanted, {}) &&
    ((shown?.look === 'board' && shown.data.every((c) => c.count === 0)) ||
      (shown?.look === 'list' && shown.data.meta.total === 0));

  const reload = () => setChanges((n) => n + 1);
  const filter = (next: Filters) => {
    setFilters(next);
    setPage(1);
  };
  const move = async (lead: Lead, stage: string, reason?: string) => {
    setProblem(null);
    // La tarjeta pasa enseguida; si no se pudo, vuelve al recargar
    if (shown?.look === 'board')
      setShown({
        look: 'board',
        data: shown.data.map((c) => ({
          ...c,
          count: c.count + (c.id === stage ? 1 : c.id === lead.stage_id ? -1 : 0),
          data:
            c.id === stage
              ? [{ ...lead, stage_id: stage }, ...c.data]
              : c.data.filter((l) => l.id !== lead.id),
        })),
      });
    try {
      await api.change(lead.id, { stage_id: stage, ...(reason && { lost_reason: reason }) });
    } finally {
      reload();
    }
  };
  const startMove = (lead: Lead, stage: string) => {
    if (setup?.stages.find((s) => s.id === stage)?.kind === 'LOST') setLosing({ lead, stage });
    else void move(lead, stage).catch((e: unknown) => setProblem((e as Error).message));
  };

  const view = setup?.views.find((v) => same(v.filters, filters));
  const chosen = same(filters, {})
    ? 'all'
    : same(filters, { owner: 'me' })
      ? 'mine'
      : (view?.id ?? 'custom');
  const summary = setup?.summary;
  const need = t.summary.needs;
  /** Vacío dice de qué depende: si no, parece que falta algo en la plataforma. */
  const facts: [name: string, value: string, need: string | false][] = [
    [
      t.summary.today,
      summary ? String(summary.today) : t.summary.none,
      summary?.today === 0 && need.today,
    ],
    [
      t.summary.open,
      summary ? words.money(soles(summary.open)) : t.summary.none,
      summary !== undefined && Number(summary.open) === 0 && need.open,
    ],
    [
      t.summary.expected(summary?.expected ? monthName(summary.expected.month) : null),
      summary?.expected ? words.money(soles(summary.expected.amount)) : t.summary.none,
      summary?.expected === null && need.expected,
    ],
    [
      t.summary.oneOf,
      summary?.one_of?.toLocaleString('es-PE') ?? t.summary.none,
      summary?.one_of === null && need.oneOf,
    ],
  ];

  return (
    <TextFiles value={whose === 'platform' ? api.files : '/api/v1/text-files/'}>
      <section className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid flex-1 basis-72 gap-1">
            {title && <PageTitle>{title}</PageTitle>}
            <p className="text-muted max-w-prose text-lg">{words.about}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button look="plain" onClick={() => setShowing('import')}>
              {t.import}
            </Button>
            <a href={hrefOf(api.exportUrl(wanted))} download className={action}>
              {t.export}
            </a>
            <Button look="plain" onClick={() => setShowing('campaign')}>
              {campaignTexts.open}
            </Button>
            <Button onClick={() => setShowing('add')}>{t.add}</Button>
          </div>
        </header>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {facts.map(([name, value, need]) => (
            <div
              key={name}
              className="border-line bg-surface grid content-start gap-1 rounded-xl border p-3 sm:p-4"
            >
              <dt className="text-muted">{name}</dt>
              <dd className="text-xl font-bold break-words">{value}</dd>
              {need && <dd className="text-muted text-[0.9375rem]">{need}</dd>}
            </div>
          ))}
        </dl>
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label={t.look}
              className="border-line bg-surface flex max-w-full overflow-x-auto rounded-xl border"
            >
              {(Object.keys(t.looks) as Look[]).map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={name === look}
                  onClick={() => setLook(name)}
                  className="aria-pressed:bg-side aria-pressed:text-side-ink not-aria-pressed:hover:bg-soft min-h-11 shrink-0 px-2 font-semibold sm:px-4"
                >
                  {t.looks[name]}
                </button>
              ))}
            </div>
            <select
              aria-label={t.views.label}
              value={chosen}
              onChange={(e) => {
                const id = e.target.value;
                filter(
                  id === 'all'
                    ? {}
                    : id === 'mine'
                      ? { owner: 'me' }
                      : (setup?.views.find((v) => v.id === id)?.filters ?? filters),
                );
              }}
              className="border-line bg-surface min-h-11 max-w-full rounded-xl border px-3 font-semibold"
            >
              <option value="all">{t.views.prefix(t.views.all)}</option>
              <option value="mine">{t.views.prefix(t.views.mine)}</option>
              {setup?.views.map((v) => (
                <option key={v.id} value={v.id}>
                  {t.views.prefix(v.mine ? v.name : t.views.team(v.name))}
                </option>
              ))}
              {chosen === 'custom' && (
                <option value="custom">{t.views.prefix(t.views.custom)}</option>
              )}
            </select>
            {chosen === 'custom' && (
              <Button look="plain" className="min-h-11! px-4!" onClick={() => setShowing('view')}>
                {t.views.save}
              </Button>
            )}
            {view?.mine && (
              <Button look="plain" className="min-h-11! px-4!" onClick={() => setShowing('unview')}>
                {t.views.remove}
              </Button>
            )}
            {whose !== 'platform' && setsFields && (
              <button
                type="button"
                disabled={setup === null}
                onClick={() => setShowing('fields')}
                className="text-brand-ink min-h-11 px-2 font-semibold underline"
              >
                {t.ownFields}
              </button>
            )}
            {look === 'board' && (
              <button
                type="button"
                disabled={setup === null}
                onClick={() => setShowing('stages')}
                className="text-brand-ink min-h-11 px-2 font-semibold underline"
              >
                {t.editStages}
              </button>
            )}
          </div>
          <FilterRow
            filters={filters}
            setup={setup}
            whose={whose}
            q={q}
            onSearch={(text) => {
              setQ(text);
              setPage(1);
            }}
            onChange={filter}
          />
        </div>
        {(setup?.unsure_phones ?? 0) > 0 && (
          <p className="bg-warn-soft flex flex-wrap items-center gap-x-3 rounded-xl px-4 py-1">
            {campaignTexts.phones.warn(setup?.unsure_phones ?? 0)}
            <button
              type="button"
              onClick={() => setShowing('phones')}
              className="min-h-11 font-semibold underline"
            >
              {campaignTexts.phones.fix}
            </button>
          </p>
        )}
        {(problem ?? setupError) && <Notice>{problem ?? setupError}</Notice>}
        <p role="status" className={said ? 'text-ok font-semibold' : 'sr-only'}>
          {said}
        </p>
        <Loaded value={shown && setup ? { shown, setup } : null} error={error}>
          {({ shown: now, setup: known }) => {
            switch (now.look) {
              case 'board':
                return (
                  <Board
                    columns={now.data}
                    stages={known.stages}
                    whose={whose}
                    path={api.path}
                    onMove={startMove}
                    first={same(wanted, {})}
                  />
                );
              case 'list':
                return now.data.data.length === 0 ? (
                  <p className="text-lg">{same(wanted, {}) ? t.empty : t.notFound}</p>
                ) : (
                  <>
                    <p role="status" className="text-muted">
                      {listTexts.count(now.data.meta.total, t.one, t.many)}
                    </p>
                    <List
                      sort={sort}
                      onSort={(next) => {
                        setSort(next);
                        setPage(1);
                      }}
                      leads={now.data.data}
                      setup={known}
                      api={api}
                      whose={whose}
                      onChanged={(text) => {
                        setSaid(text);
                        reload();
                      }}
                    />
                    <Pager
                      page={now.data.meta.page}
                      pages={now.data.meta.pages}
                      onChange={setPage}
                    />
                  </>
                );
              case 'calendar':
                return <Agenda todos={now.data} api={api} whose={whose} onChanged={reload} />;
              case 'forecast':
                return <Outlook forecast={now.data} />;
            }
          }}
        </Loaded>
        {openId !== null && setup && (
          <LeadCard
            key={openId}
            id={openId}
            api={api}
            setup={setup}
            whose={whose}
            makeClient={makeClient}
            first={openId === firstId}
            onChanged={reload}
            onClose={() => navigate(api.path)}
          />
        )}
        {showing === 'add' && (
          <Add
            api={api}
            whose={whose}
            setup={setup}
            onDone={(id, isNew) => {
              setShowing(null);
              if (isNew) {
                if (nobody) setFirstId(id);
                reload();
              }
              navigate(`${api.path}/${id}`);
            }}
            onClose={() => setShowing(null)}
          />
        )}
        {showing === 'campaign' && (
          <Campaigns api={api} filters={wanted} onSent={reload} onClose={() => setShowing(null)} />
        )}
        {showing === 'phones' && (
          <Phones
            api={api}
            country={setup?.country ?? 'PE'}
            onDone={reload}
            onClose={() => setShowing(null)}
          />
        )}
        {showing === 'import' && (
          <Import
            api={api}
            whose={whose}
            fields={(setup?.fields ?? []).map((f) => f.name)}
            onLoaded={reload}
            onClose={() => setShowing(null)}
          />
        )}
        {showing === 'stages' && setup && (
          <Stages
            api={api}
            stages={setup.stages}
            onDone={(next) => {
              setSetup(next);
              setShowing(null);
              reload();
            }}
            onClose={() => setShowing(null)}
          />
        )}
        {showing === 'fields' && setup && (
          <OwnFieldsDialog
            about="leads"
            page={{
              data: setup.fields ?? [],
              asks_birth_date: true,
              categories: setup.areas ?? [],
            }}
            onSaved={() => {
              setShowing(null);
              reload();
            }}
            onClose={() => setShowing(null)}
          />
        )}
        {showing === 'view' && (
          <SaveView
            api={api}
            filters={filters}
            onDone={(next) => {
              setSetup(next);
              setShowing(null);
            }}
            onClose={() => setShowing(null)}
          />
        )}
        {showing === 'unview' && view && (
          <Confirm
            title={t.views.removeAsk(view.name)}
            detail={t.views.removeAbout}
            action={t.views.removeDo}
            onConfirm={async () => {
              setSetup(await api.dropView(view.id));
              filter({});
            }}
            onClose={() => setShowing(null)}
          />
        )}
        {losing && (
          <Lost
            hint={words.lostHint}
            onSave={async (reason) => {
              await move(losing.lead, losing.stage, reason);
              setLosing(null);
            }}
            onClose={() => setLosing(null)}
          />
        )}
      </section>
    </TextFiles>
  );
}

function FilterRow({
  filters,
  setup,
  whose,
  q,
  onSearch,
  onChange,
}: {
  filters: Filters;
  setup: CrmSetup | null;
  whose: Whose;
  q: string;
  onSearch: (text: string) => void;
  onChange: (next: Filters) => void;
}) {
  const f = t.filters;
  const [open, setOpen] = useState(false);
  const pick = (
    name: Exclude<keyof Filters, 'own'>,
    label: string,
    options: [string, string][],
    others: [string, string][] = [],
  ) => (
    <Pick
      name={label}
      options={options}
      others={others}
      value={filters[name] ?? ''}
      onChange={(e) => onChange({ ...filters, [name]: e.target.value })}
    />
  );
  const plain = (list: string[]): [string, string][] => list.map((x) => [x, x]);
  const others = (setup?.people ?? []).filter((p) => p.id !== setup?.me);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative flex-1 basis-52 sm:max-w-64">
        <span className="sr-only">{f.search}</span>
        <Search
          aria-hidden="true"
          className="text-muted pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2"
        />
        <input
          type="search"
          placeholder={f.search}
          value={q}
          maxLength={100}
          onChange={(e) => onSearch(e.target.value)}
          className="border-line bg-surface min-h-11 w-full rounded-xl border pr-3 pl-10"
        />
      </label>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="border-line flex min-h-11 items-center gap-2 rounded-xl border px-4 font-semibold sm:hidden"
      >
        <SlidersHorizontal aria-hidden="true" className="size-5" /> {f.button}
      </button>
      <div
        className={`${open ? 'grid' : 'hidden'} w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap`}
      >
        {pick('owner', f.owner, [
          ['me', f.me],
          ['none', f.nobody],
          ...others.map((p): [string, string] => [p.id, p.name]),
        ])}
        {pick(
          'stage',
          f.stage,
          (setup?.stages ?? []).map((s) => [s.id, s.name]),
        )}
        {whose === 'platform' && pick('kind', f.kind, Object.entries(t.kinds))}
        {pick('source', f.source, Object.entries(t.sources))}
        {whose === 'platform'
          ? pick('plan', f.plan, plain(setup?.plans ?? []))
          : pick('plan', f.interest, plain(setup?.interests ?? []), plain(setup?.others ?? []))}
        {(setup?.areas?.length ?? 0) > 0 &&
          pick(
            'area',
            f.area,
            (setup?.areas ?? []).map((a): [string, string] => [a.id, a.name]),
          )}
        {(setup?.campaigns?.length ?? 0) > 0 &&
          pick('campaign', f.campaign, plain(setup?.campaigns ?? []))}
        {(filters.country || (setup?.countries?.length ?? 0) > 1) &&
          pick(
            'country',
            f.country,
            (setup?.countries ?? [])
              .map((code): [string, string] => [code, countryNames[code] ?? code])
              .sort(([, a], [, b]) => a.localeCompare(b, 'es')),
          )}
        <input
          aria-label={f.job}
          placeholder={f.job}
          value={filters.job ?? ''}
          maxLength={80}
          onChange={(e) => onChange({ ...filters, job: e.target.value })}
          className="border-line bg-surface min-h-11 rounded-xl border px-3 sm:w-32"
        />
        {(setup?.fields ?? []).map((field) => {
          const value = filters.own?.[field.id] ?? '';
          const set = (next: string) =>
            onChange({ ...filters, own: { ...filters.own, [field.id]: next } });
          return field.kind === 'CHOICE' ? (
            <Pick
              key={field.id}
              name={field.name}
              options={plain(field.choices)}
              value={value}
              onChange={(e) => set(e.target.value)}
            />
          ) : (
            <input
              key={field.id}
              aria-label={field.name}
              placeholder={field.name}
              value={value}
              maxLength={100}
              onChange={(e) => set(e.target.value)}
              className="border-line bg-surface min-h-11 rounded-xl border px-3 sm:w-36"
            />
          );
        })}
        {pick('when', f.when, Object.entries(t.whens))}
        {(setup?.tags.length ?? 0) > 0 && pick('tag', f.tag, plain(setup?.tags ?? []))}
      </div>
      {(q !== '' || !same(filters, {})) && (
        <button
          type="button"
          onClick={() => {
            onSearch('');
            onChange({});
          }}
          className="text-brand-ink min-h-11 px-2 font-semibold underline"
        >
          {f.clear}
        </button>
      )}
    </div>
  );
}
