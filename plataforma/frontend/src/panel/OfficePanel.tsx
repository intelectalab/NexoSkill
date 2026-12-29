import {
  CircleUserRound,
  Clock,
  CreditCard,
  FileWarning,
  GraduationCap,
  MessageCircle,
  MessageSquareText,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
  TriangleAlert,
  Upload,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { type ReactNode, useContext, useState } from 'react';

import { agenda } from '../agenda/api';
import { myPlan } from '../billing/api';
import { PlanBox } from '../billing/PlanBox';
import { courses } from '../courses/api';
import { ago } from '../dates';
import type { Me } from '../institution/api';
import { audit } from '../institution/people/rolesApi';
import { Classrooms } from '../kids/Classrooms';
import { Tag } from '../participation/common';
import { useMay } from '../permissions';
import { money, sales } from '../sales/api';
import { methods } from '../sales/texts';
import { institutionBook, recentTickets } from '../support/api';
import { TemplateContext, useFeature, useSay } from '../template';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { type BlockId, panel } from './api';
import { Row } from './Board';
import { Ranking, TrendChart } from './Chart';
import { useGarden } from './garden';
import { Heat } from './Heat';
import {
  Courses,
  DAY,
  type Figure,
  Help,
  News,
  PanelPage,
  Pending,
  type PendingLine,
  Shortcuts,
  Soon,
} from './parts';
import { texts } from './texts';

const t = texts;
/** Los montos redondos van sin céntimos. */
const soles = (value: number) => money(String(value)).replace(/[.,]00$/, '');
const whole = (value: number) => String(value);

/** Donde se enseña: primero los cursos y a quién ayudar. */
const TEACHES: BlockId[] = [
  'pending',
  'enrollments',
  'courses',
  'soon',
  'help',
  'visits',
  'tickets',
  'news',
  'teachers',
  'activity',
  'income',
  'products',
  'subscribers',
  'methods',
  'plan',
  'shortcuts',
];
/** Donde se vive de vender: primero lo cobrado. */
const SELLS: BlockId[] = [
  'pending',
  'income',
  'products',
  'subscribers',
  'soon',
  'methods',
  'tickets',
  'news',
  'activity',
  'enrollments',
  'courses',
  'help',
  'visits',
  'teachers',
  'plan',
  'shortcuts',
];
/** En esas empiezan apagadas, para no llenar el panel. */
const EXTRA: BlockId[] = ['enrollments', 'courses', 'help', 'visits', 'teachers'];

/** El panel de la administración: lo que espera, lo que se cobró y cómo van los cursos. */
export function OfficePanel({ me }: { me: Me }) {
  const say = useSay();
  const { level } = useContext(TemplateContext);
  const [now] = useState(() => new Date());
  const [days, setDays] = useState(30);
  const sees = useMay('reports.view');
  const people = useMay('people.manage');
  const attends = useMay('support.manage');
  const audits = useMay('audit.view');
  const manages = useMay('institution.manage');
  const selling = useFeature('sales');
  const sells = useMay('sales.manage') && selling;
  const business = level === 'ACADEMY' || level === 'CENTER';
  const period = String(days);
  const garden = useGarden(level === 'KINDER', false);

  const [data, dataError, setData] = useLoad(
    (signal) => (sees ? panel.get(signal) : Promise.resolve(null)),
    'panel',
  );
  const [facts, wholeError] = useLoad(
    (signal) => (sees ? panel.institution(days, signal) : Promise.resolve(null)),
    period,
  );
  const [takings, takingsError] = useLoad(
    (signal) => (sells ? sales.summary(days, signal) : Promise.resolve(null)),
    `${period}:${String(sells)}`,
  );
  const [desk, deskError] = useLoad(
    (signal) => (attends ? recentTickets(signal) : Promise.resolve(null)),
    'desk',
  );
  const [complaints, complaintsError] = useLoad(
    (signal) =>
      attends
        ? institutionBook.list(false, 1, signal).then((p) => p.waiting)
        : Promise.resolve(null),
    'book',
  );
  const [log, logError] = useLoad(
    (signal) =>
      audits
        ? audit({ group: '', q: '', about: '', day: '' }, 1, signal).then((p) => p.data)
        : Promise.resolve(null),
    'log',
  );
  const [all, allError] = useLoad((signal) => courses.list('', signal), 'courses');
  const [entries, entriesError] = useLoad(
    (signal) => agenda.between(now, new Date(now.getTime() + 7 * DAY), signal),
    'soon',
  );

  // Una institución anterior a los planes no tiene ninguno: el recuadro no sale
  const [contract, contractError] = useLoad(
    (signal) => (manages ? myPlan.show(signal) : Promise.resolve({ plan: null })),
    'plan',
  );

  const known =
    (!sees || (data !== null && facts !== null)) &&
    (!sells || takings !== null) &&
    (!attends || (desk !== null && complaints !== null));
  const lines: PendingLine[] = [
    { n: takings?.waiting ?? 0, text: t.pending.payments, to: '/ventas', icon: ShoppingCart },
    { n: takings?.late.orders ?? 0, text: t.pending.late, to: '/ventas', icon: Clock },
    { n: complaints ?? 0, text: t.pending.complaints, to: '/reclamaciones', icon: FileWarning },
    {
      n: facts?.ungraded.answers ?? 0,
      text: t.pending.answers,
      to: '/cursos',
      icon: MessageSquareText,
    },
    { n: facts?.ungraded.tasks ?? 0, text: t.pending.tasks, to: '/cursos', icon: Upload },
    { n: desk?.waiting ?? 0, text: t.pending.tickets, to: '/soporte', icon: MessageCircle },
    {
      n: people ? (facts?.invited ?? 0) : 0,
      text: t.pending.invited,
      to: '/usuarios',
      icon: CircleUserRound,
    },
    { n: data?.risk ?? 0, text: t.pending.risk, to: '/avance', icon: TriangleAlert },
  ];

  const plans = takings !== null && takings.subscribers.plans.length > 0;
  const o = t.office;
  const progress = data?.courses.filter((c) => c.students > 0) ?? [];
  const learners = progress.reduce((sum, c) => sum + c.students, 0);
  const earned: (Figure | false)[] = sells
    ? [
        {
          to: '/ventas',
          icon: Wallet,
          text: [o.income, ''],
          value: takings ? soles(takings.income.now) : undefined,
          trend: takings?.income,
        },
        plans && {
          to: '/ventas/planes',
          icon: GraduationCap,
          text: o.paying,
          value: takings.subscribers.paying,
        },
        plans && {
          to: '/ventas/planes',
          icon: CreditCard,
          text: o.monthly,
          value: soles(takings.subscribers.monthly),
        },
        plans && {
          to: '/ventas/planes',
          icon: RefreshCw,
          text: o.late,
          value: takings.subscribers.late,
        },
        {
          to: '/ventas',
          icon: Clock,
          text: o.owed,
          value: takings ? soles(takings.late.amount) : undefined,
        },
        { to: '/ventas', icon: ShoppingCart, text: o.confirm, value: takings?.waiting },
      ]
    : [];
  const study: (Figure | false)[] = [
    sees && {
      to: people ? '/alumnos' : '/avance',
      icon: UserPlus,
      text: [o.enrollments, ''],
      value: facts?.enrollments.now,
      trend: facts?.enrollments,
    },
    sees && {
      to: '/avance',
      icon: GraduationCap,
      text: [o.active[0], o.entered(t.periods[days as keyof typeof t.periods])],
      value: facts?.active.now,
      of: facts?.active.all,
    },
    sees && {
      to: '/avance',
      icon: TrendingUp,
      text: [o.progress[0], o.published(all?.filter((c) => c.published).length ?? 0)],
      // De cada alumno en cada curso: uno grande pesa más que uno chico
      value: data
        ? learners === 0
          ? '—'
          : `${String(Math.round(progress.reduce((sum, c) => sum + c.progress * c.students, 0) / learners))}%`
        : undefined,
    },
    attends && {
      to: '/soporte',
      icon: MessageCircle,
      text: [o.tickets[0], o.answered(desk?.minutes ?? null)],
      value: desk?.waiting,
    },
  ];
  const chosen = business && sells ? earned : [...earned.slice(0, 1), ...study];
  const figures = chosen.filter((f) => f !== false).slice(0, 5);

  const allowed = (id: BlockId): boolean => {
    if (id === 'income' || id === 'products' || id === 'methods') return sells;
    if (id === 'subscribers') return sells && plans;
    if (id === 'tickets') return attends;
    if (id === 'activity') return audits;
    if (id === 'plan') return contractError !== null || (contract?.plan ?? null) !== null;
    if (id === 'pending') return sees || sells || attends;
    return ['enrollments', 'help', 'visits', 'teachers'].includes(id) ? sees : true;
  };

  const body: Partial<Record<BlockId, () => ReactNode>> = {
    pending: () =>
      garden ? (
        // Un pago o un reclamo también esperan en un jardín
        garden.pending(lines.filter((line) => line.to !== '/avance'))
      ) : (
        <Loaded
          value={known ? lines : null}
          error={dataError ?? wholeError ?? takingsError ?? deskError ?? complaintsError}
        >
          {(shown) => <Pending lines={shown} />}
        </Loaded>
      ),
    income: () => (
      <Loaded value={takings} error={takingsError}>
        {({ income }) => <TrendChart name={t.blocks.income} trend={income} show={soles} />}
      </Loaded>
    ),
    enrollments: () => (
      <Loaded value={facts} error={wholeError}>
        {({ enrollments }) => (
          <TrendChart name={t.blocks.enrollments} trend={enrollments} show={whole} />
        )}
      </Loaded>
    ),
    courses: () => (
      <Loaded
        value={all && (!sees || data) ? all : null}
        error={allError ?? (sees ? dataError : null)}
      >
        {(list) => <Courses list={list} data={data} empty={t.courses.emptyOffice} max={6} />}
      </Loaded>
    ),
    soon: () => (
      <Loaded value={entries} error={entriesError}>
        {(list) => <Soon list={list} now={now} />}
      </Loaded>
    ),
    help: () => (
      <Loaded value={data} error={dataError}>
        {(shown) => <Help data={shown} at="/avance" onChange={setData} />}
      </Loaded>
    ),
    visits: () => <Heat days={days} />,
    news: () => <News />,
    products: () => (
      <Loaded value={takings} error={takingsError}>
        {({ products }) =>
          products.length === 0 ? (
            <p className="text-muted">{t.none.products}</p>
          ) : (
            <Ranking
              items={products.map((p) => ({
                name: p.title,
                value: p.sales,
                shown: String(p.sales),
              }))}
            />
          )
        }
      </Loaded>
    ),
    methods: () => (
      <Loaded value={takings} error={takingsError}>
        {({ methods: used }) =>
          used.length === 0 ? (
            <p className="text-muted">{t.none.methods}</p>
          ) : (
            <Ranking
              items={used.map((m) => ({
                name: methods[m.method],
                value: m.amount,
                shown: soles(m.amount),
              }))}
            />
          )
        }
      </Loaded>
    ),
    subscribers: () => (
      <Loaded value={takings} error={takingsError}>
        {({ subscribers }) => (
          <Ranking
            items={subscribers.plans.map((p) => ({
              name: p.title,
              value: p.people,
              shown: String(p.people),
            }))}
          />
        )}
      </Loaded>
    ),
    tickets: () => (
      <Loaded value={desk} error={deskError}>
        {({ latest }) =>
          latest.length === 0 ? (
            <p className="text-muted">{t.none.tickets}</p>
          ) : (
            <ul>
              {latest.map((ticket) => (
                <Row
                  key={ticket.id}
                  title={
                    <Link to={`/soporte/${ticket.id}`} className="text-brand-ink underline">
                      {ticket.subject}
                    </Link>
                  }
                  detail={`${ticket.who} · ${ago(ticket.at)}`}
                >
                  <Tag warn={ticket.status === 'OPEN'}>{t.ticket[ticket.status]}</Tag>
                </Row>
              ))}
            </ul>
          )
        }
      </Loaded>
    ),
    teachers: () => (
      <Loaded value={facts} error={wholeError}>
        {({ teachers }) =>
          teachers.length === 0 ? (
            <p className="text-muted">{say(t.none.teachers)}</p>
          ) : (
            <ul>
              {teachers.map((p) => (
                <Row
                  key={p.id}
                  title={p.name}
                  detail={say(t.teacher(p.courses, p.last_seen && ago(p.last_seen)))}
                />
              ))}
            </ul>
          )
        }
      </Loaded>
    ),
    activity: () => (
      <Loaded value={log} error={logError}>
        {(moves) =>
          moves.length === 0 ? (
            <p className="text-muted">{t.none.activity}</p>
          ) : (
            <ul>
              {moves.slice(0, 6).map((m) => (
                <Row
                  key={m.id}
                  title={
                    <>
                      {m.who} <span className="font-normal">{m.what}</span>
                    </>
                  }
                  detail={ago(m.at)}
                />
              ))}
            </ul>
          )
        }
      </Loaded>
    ),
    plan: () => (
      <Loaded value={contract?.plan ?? null} error={contractError}>
        {(plan) => <PlanBox plan={plan} />}
      </Loaded>
    ),
    shortcuts: () => <Shortcuts me={me} />,
  };

  return (
    <PanelPage
      me={me}
      waiting={known ? lines.reduce((sum, line) => sum + line.n, 0) : null}
      days={days}
      onDays={sees || sells ? setDays : null}
      order={business ? SELLS : TEACHES}
      hidden={business && sells ? EXTRA : []}
      allowed={allowed}
      figures={figures}
      body={body}
      garden={garden}
    >
      {garden && <Classrooms />}
    </PanelPage>
  );
}
