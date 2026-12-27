import {
  Clock,
  CreditCard,
  Filter,
  FlaskConical,
  Gauge,
  GraduationCap,
  MessageCircle,
  School,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';

import { Usage } from '../billing/Usage';
import { today } from '../dates';
import { asApiError } from '../http';
import { soles } from '../leads/look';
import { Board, Box } from '../panel/Board';
import { Ranking, TrendChart } from '../panel/Chart';
import { type Figure, Figures, Pending, type PendingLine } from '../panel/parts';
import { texts as panel } from '../panel/texts';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import type { Admin } from './api';
import { clientsApi, type Dashboard as Data } from './clientsApi';
import { clientsTexts } from './clientsTexts';
import { pagesOf } from './menu';
import { plansTexts } from './plansTexts';
import { texts } from './texts';

const t = clientsTexts.panel;
const PERIODS = [7, 30, 90, 180] as const;
const money = (value: number) => soles(value.toFixed(2));

/** Lo que espera hoy, según lo que cada quien atiende. */
function linesOf({ clients, sales, support }: Data, admin: Admin): PendingLine[] {
  const p = t.pendings;
  const opens = pagesOf(admin).map((page) => page.path);
  const list = opens.includes('/clientes') ? '/clientes' : '/uso';
  return [
    { n: sales?.late ?? 0, text: p.late, to: '/tareas', icon: Clock },
    { n: support?.waiting ?? 0, text: p.waiting, to: '/soporte', icon: MessageCircle },
    {
      n: clients?.late ?? 0,
      text: p.overdue,
      to: opens.includes('/cobros') ? '/cobros' : list,
      icon: CreditCard,
    },
    { n: clients?.trials ?? 0, text: p.trials, to: list, icon: FlaskConical },
    { n: clients?.near ?? 0, text: p.near, to: '/uso', icon: Gauge },
  ];
}

export function Dashboard({ admin, onLeave }: { admin: Admin; onLeave: () => void }) {
  const [now] = useState(() => new Date());
  const [days, setDays] = useState<number>(30);
  const [data, error] = useLoad(
    (signal) =>
      clientsApi
        .dashboard(days)(signal)
        .catch((e: unknown) => {
          // La sesión se cierra sola al rato: se vuelve al ingreso
          if (asApiError(e).status === 401 && !signal.aborted) onLeave();
          throw e;
        }),
    String(days),
  );
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <p className="text-muted">{today(now)}</p>
          <h1 className="text-4xl leading-tight font-semibold">{panel.greeting(now.getHours())}</h1>
        </div>
        {data?.money && (
          <div
            role="group"
            aria-label={panel.period}
            className="bg-soft rounded-button flex p-[5px] max-sm:w-full"
          >
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={days === p}
                onClick={() => setDays(p)}
                className={`rounded-button min-h-11 px-1 font-semibold whitespace-nowrap max-sm:flex-1 max-sm:text-[15px] sm:px-5 ${days === p ? 'bg-frame text-frame-ink' : ''}`}
              >
                {panel.periods[p]}
              </button>
            ))}
          </div>
        )}
      </header>
      <Loaded value={data} error={error}>
        {(all) => {
          const { clients, money: income, sales, support } = all;
          const lines = linesOf(all, admin);
          const figures: (Figure | null)[] = [
            income && {
              to: '/cobros',
              icon: Wallet,
              text: t.monthly as [string, string],
              value: money(income.monthly),
            },
            income && {
              to: '/cobros',
              icon: CreditCard,
              text: t.paid as [string, string],
              value: money(income.paid.now),
              trend: income.paid,
            },
            clients && {
              to: '/uso',
              icon: School,
              text: [t.clients, t.trials(clients.trials)],
              value: clients.active,
            },
            clients && {
              to: '/uso',
              icon: GraduationCap,
              text: t.students as [string, string],
              value: clients.students.toLocaleString('es-PE'),
            },
            sales && {
              to: '/prospectos',
              icon: Filter,
              text: [t.deals, t.leads(sales.open)],
              value: money(sales.amount),
            },
            support && {
              to: '/soporte',
              icon: MessageCircle,
              text: t.tickets as [string, string],
              value: support.open,
            },
          ];
          const shown = figures.filter((f) => f !== null);
          if (shown.length === 0)
            return (
              <p className="text-lg">
                {admin.permissions.length === 0 ? texts.nothing : t.nothing}
              </p>
            );
          return (
            <>
              <Figures items={shown} />
              <Board>
                <Box title={t.pending}>
                  <Pending lines={lines} />
                </Box>
                {income && (
                  <Box title={t.chart} wide={2}>
                    <TrendChart name={t.chart} trend={income.paid} show={money} />
                  </Box>
                )}
                {sales && (
                  <Box title={t.funnel}>
                    <Ranking
                      items={sales.stages.map((s) => ({
                        name: s.name,
                        value: s.count,
                        shown: String(s.count),
                      }))}
                    />
                  </Box>
                )}
                {clients && (
                  <Box title={t.plans}>
                    {clients.plans.length === 0 ? (
                      <p>{t.empty}</p>
                    ) : (
                      <Ranking
                        items={clients.plans.map((p) => ({
                          name: p.name || plansTexts.noPlan,
                          value: p.count,
                          shown: String(p.count),
                        }))}
                      />
                    )}
                  </Box>
                )}
                {clients && clients.top.length > 0 && (
                  <Box title={t.use}>
                    <div className="grid gap-4">
                      {clients.top.map((c) => (
                        <Usage key={c.id} of={{ key: 'STUDENTS', ...c }} name={c.name} />
                      ))}
                    </div>
                  </Box>
                )}
              </Board>
            </>
          );
        }}
      </Loaded>
    </section>
  );
}
