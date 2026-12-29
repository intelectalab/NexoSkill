import { Empty } from '../ui/Empty';
import { ChartNoAxesColumn, Search, SlidersHorizontal, X } from 'lucide-react';
import { PageTitle } from '../ui/PageTitle';
import { type SelectHTMLAttributes, useDeferredValue, useState } from 'react';

import { dayOf } from '../dates';
import { navigate } from '../router';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import type { DeskApi, DeskFilter, DeskSetup, DeskTicket, Tray } from './api';
import { DueTag, PriorityTag } from './look';
import { NewTicket } from './NewTicket';
import { Report } from './Report';
import { Setup } from './Setup';
import { Pager } from './Tabs';
import { texts } from './texts';
import { TicketView } from './TicketView';

const t = texts.desk;
type Filters = Omit<DeskFilter, 'tray' | 'page'>;

/** Los tickets por atender: la lista a la izquierda y el elegido a la derecha. Los usa la institución y también el equipo de NexoSkill. */
export function Desk({
  api,
  about,
  ticketId,
  setsUp = true,
  reports = true,
}: {
  api: DeskApi;
  about: string;
  ticketId: string | undefined;
  /** Puede cambiar las áreas y ver el informe. */
  setsUp?: boolean;
  reports?: boolean;
}) {
  const [tray, setTray] = useState<Tray>('ALL');
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<Filters>({});
  const [q, setQ] = useState('');
  const search = useDeferredValue(q.trim());
  const [changes, setChanges] = useState(0);
  const [showing, setShowing] = useState<'setup' | 'new' | 'report' | null>(null);
  const [setup, , setSetup] = useLoad((signal) => api.setup(signal), 'setup');
  const [clients] = useLoad((signal) => api.clients(signal), 'clients');
  const wanted: DeskFilter = { ...filters, tray, page, ...(search && { q: search }) };
  const [shown, error] = useLoad(
    (signal) => api.list(wanted, signal).then((p) => ({ ...p, tray })),
    `${JSON.stringify(wanted)}/${String(changes)}`,
  );
  const filtering = search !== '' || Object.values(filters).some(Boolean);
  const filter = (next: Filters) => {
    setFilters({ ...filters, ...next });
    setPage(1);
  };
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <header
        className={`flex flex-wrap items-center justify-between gap-3 ${ticketId ? 'max-lg:hidden' : ''}`}
      >
        <div className="grid gap-1">
          <PageTitle>{t.title}</PageTitle>
          <p className="text-muted text-lg">{about}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {reports && (
            <Button look="plain" onClick={() => setShowing('report')}>
              <ChartNoAxesColumn aria-hidden="true" className="-ml-1 inline size-5" /> {t.report}
            </Button>
          )}
          <Button look="plain" disabled={setup === null} onClick={() => setShowing('setup')}>
            {t.setup}
          </Button>
          <Button disabled={setup === null} onClick={() => setShowing('new')}>
            {t.new}
          </Button>
        </div>
      </header>
      <div className={`grid gap-3 ${ticketId ? 'max-lg:hidden' : ''}`}>
        <div
          role="group"
          aria-label={t.filter}
          className="border-line bg-surface flex max-w-full gap-0.5 justify-self-start overflow-x-auto rounded-xl border"
        >
          {(Object.keys(t.trays) as Tray[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === tray}
              onClick={() => {
                setTray(key);
                setPage(1);
              }}
              className="aria-pressed:bg-side aria-pressed:text-side-ink not-aria-pressed:hover:bg-soft min-h-11 shrink-0 px-4 font-semibold"
            >
              {t.trays[key]}
              {key !== 'SOLVED' && shown ? ` ${String(shown.counts[key])}` : ''}
            </button>
          ))}
        </div>
        <FilterRow
          filters={filters}
          setup={setup}
          clients={clients ?? []}
          q={q}
          onSearch={(text) => {
            setQ(text);
            setPage(1);
          }}
          onChange={filter}
          onClear={
            filtering
              ? () => {
                  setFilters({});
                  setQ('');
                }
              : null
          }
        />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div className={`grid gap-3 ${ticketId ? 'max-lg:hidden' : ''}`}>
          <Loaded value={shown} error={error}>
            {({ data, meta, tray: of }) => (
              <>
                {data.length === 0 ? (
                  <Empty>{filtering ? t.nothing : t.empty[of]}</Empty>
                ) : (
                  <ul className="grid gap-2">
                    {data.map((ticket) => (
                      <li key={ticket.id}>
                        <Row ticket={ticket} chosen={ticket.id === ticketId} />
                      </li>
                    ))}
                  </ul>
                )}
                <Pager page={page} pages={meta.pages} onChange={setPage} />
              </>
            )}
          </Loaded>
        </div>
        {ticketId ? (
          <TicketView
            key={ticketId}
            api={api}
            id={ticketId}
            setup={setup}
            onTag={(tag) => {
              filter({ tag });
              navigate('/soporte');
            }}
            onChanged={() => setChanges((n) => n + 1)}
          />
        ) : (
          <p className="border-line text-muted grid min-h-64 place-items-center rounded-2xl border border-dashed p-6 text-center max-lg:hidden">
            {t.choose}
          </p>
        )}
      </div>
      {showing === 'setup' && setup && (
        <Setup
          api={api}
          setup={setup}
          edits={setsUp}
          onChange={setSetup}
          onClose={() => setShowing(null)}
        />
      )}
      {showing === 'new' && setup && (
        <NewTicket
          api={api}
          setup={setup}
          clients={clients ?? []}
          onDone={(id) => {
            setShowing(null);
            setChanges((n) => n + 1);
            navigate(`/soporte/${id}`);
          }}
          onClose={() => setShowing(null)}
        />
      )}
      {showing === 'report' && <Report api={api} onClose={() => setShowing(null)} />}
    </section>
  );
}

function Row({ ticket, chosen }: { ticket: DeskTicket; chosen: boolean }) {
  return (
    <Link
      to={`/soporte/${ticket.id}`}
      aria-current={chosen ? 'true' : undefined}
      className="border-line bg-surface hover:bg-soft aria-[current=true]:border-brand aria-[current=true]:bg-soft grid gap-1.5 rounded-xl border p-3 no-underline"
    >
      <span className="flex items-start justify-between gap-2">
        <span className="text-muted min-w-0 text-[0.9375rem] break-words">
          {ticket.code} · {ticket.who}
        </span>
        <PriorityTag of={ticket.priority} />
      </span>
      <span className="font-bold break-words">{ticket.subject}</span>
      <span className="text-muted flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.9375rem]">
        <span>{ticket.area ?? t.noArea}</span>
        <DueTag ticket={ticket} />
        <span>{ticket.assignee ?? t.nobody}</span>
      </span>
    </Link>
  );
}

function Pick({
  name,
  options,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  name: string;
  options: [string, string][];
}) {
  return (
    <select
      aria-label={name}
      className="border-line bg-surface min-h-11 max-w-44 rounded-xl border px-3 font-semibold max-sm:max-w-none"
      {...props}
    >
      <option value="">{name}</option>
      {options.map(([value, text]) => (
        <option key={value} value={value}>
          {text}
        </option>
      ))}
    </select>
  );
}

function FilterRow({
  filters,
  setup,
  clients,
  q,
  onSearch,
  onChange,
  onClear,
}: {
  filters: Filters;
  setup: DeskSetup | null;
  clients: { id: string; name: string }[];
  q: string;
  onSearch: (text: string) => void;
  onChange: (next: Filters) => void;
  onClear: (() => void) | null;
}) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState('');
  const named = (list: { id: string; name: string }[]): [string, string][] =>
    list.map((x) => [x.id, x.name]);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative flex-1 basis-60 sm:max-w-72">
        <span className="sr-only">{t.search}</span>
        <Search
          aria-hidden="true"
          className="text-muted pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2"
        />
        <input
          type="search"
          placeholder={t.search}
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
        <SlidersHorizontal aria-hidden="true" className="size-5" /> {t.filters}
      </button>
      <div
        className={`${open ? 'grid' : 'hidden'} w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap`}
      >
        <Pick
          name={t.all.area}
          options={named(setup?.areas ?? [])}
          value={filters.area ?? ''}
          onChange={(e) => onChange({ area: e.target.value })}
        />
        <Pick
          name={t.all.priority}
          options={Object.entries(t.priorities)}
          value={filters.priority ?? ''}
          onChange={(e) => onChange({ priority: e.target.value })}
        />
        <Pick
          name={t.all.status}
          options={Object.entries(t.statuses)}
          value={filters.status ?? ''}
          onChange={(e) => onChange({ status: e.target.value })}
        />
        {clients.length > 0 && (
          <Pick
            name={t.all.client}
            options={named(clients)}
            value={filters.client ?? ''}
            onChange={(e) => onChange({ client: e.target.value })}
          />
        )}
        <Pick
          name={t.all.assignee}
          options={named(setup?.people ?? [])}
          value={filters.assignee ?? ''}
          onChange={(e) => onChange({ assignee: e.target.value })}
        />
        <Pick
          name={t.all.from}
          options={Object.entries(t.dates)}
          value={filters.from ? days : ''}
          onChange={(e) => {
            const back = e.target.value;
            setDays(back);
            onChange({
              from: back === '' ? '' : dayOf(new Date(Date.now() - Number(back) * 86_400_000)),
            });
          }}
        />
      </div>
      {filters.tag && (
        <button
          type="button"
          onClick={() => onChange({ tag: '' })}
          className="bg-soft flex min-h-11 items-center gap-2 rounded-full px-4 font-semibold"
        >
          {t.tagged(filters.tag)} <X aria-hidden="true" className="size-4" />
        </button>
      )}
      {onClear && (
        <button
          type="button"
          onClick={onClear}
          className="text-brand-ink min-h-11 px-2 font-semibold underline"
        >
          {t.clear}
        </button>
      )}
    </div>
  );
}
