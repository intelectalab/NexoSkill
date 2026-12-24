import { useEffect, useState } from 'react';

import { ComingUp } from '../agenda/Soon';
import { today } from '../dates';
import { useMay } from '../permissions';
import { reports } from '../reports/api';
import { sales } from '../sales/api';
import { texts as salesTexts } from '../sales/texts';
import { institutionBook, institutionDesk } from '../support/api';
import { texts as support } from '../support/texts';
import { useFeature, useSay } from '../template';
import { Link } from '../ui/Link';
import { useLoad } from '../ui/useLoad';
import { api, type Role } from './api';
import { texts as templateTexts } from './templateTexts';
import { texts } from './texts';

const t = texts.adminHome;

interface Pending {
  path: string;
  page: string;
  /** Null mientras carga. */
  count: number | null;
  what: string;
  error?: string | null;
}

interface Place {
  path: string;
  name: string;
  detail: string;
}

/** Lo que espera al administrador, contado, y después todo lo que puede cambiar, por asunto. */
export function AdminHome({ name }: { name: string }) {
  const say = useSay();
  const [now] = useState(() => new Date());
  const families = useFeature('families');
  const timetable = useFeature('timetable');
  const campuses = useFeature('campuses');
  const selling = useFeature('sales');
  const people = useMay('people.manage');
  const institution = useMay('institution.manage');
  const seesReports = useMay('reports.view');
  const seesRoles = useMay('roles.manage');
  const attends = useMay('support.manage');
  const sells = useMay('sales.manage') && selling;
  const seesAudit = useMay('audit.view');
  const [follow, followError] = useLoad(
    (signal) => (seesReports ? reports.followUp('', 'CALL', 1, signal) : Promise.resolve(null)),
    'call',
  );
  const [waiting, waitingError] = useLoad(async (signal) => {
    if (!attends) return null;
    const [desk, book] = await Promise.all([
      institutionDesk.list('OPEN', 1, signal),
      institutionBook.list(false, 1, signal),
    ]);
    return { support: desk.waiting, complaints: book.waiting };
  }, 'waiting');
  const [payments, paymentsError] = useLoad(
    (signal) => (sells ? sales.list('REVIEW', '', 1, signal) : Promise.resolve(null)),
    'sales',
  );
  const [counts, setCounts] = useState<Partial<Record<Role, number>>>({});

  useEffect(() => {
    if (!people) return;
    const controller = new AbortController();
    for (const role of ['STUDENT', 'TEACHER'] as const) {
      api.people(role, '', 1, controller.signal).then(
        ({ meta }) => setCounts((current) => ({ ...current, [role]: meta.total })),
        () => undefined,
      );
    }
    return () => controller.abort();
  }, [people]);

  const count = (role: Role, [one, many]: readonly [string, string]) => {
    const n = counts[role];
    return n === undefined ? texts.loading : `${String(n)} ${say(n === 1 ? one : many)}`;
  };

  const pending: Pending[] = [
    ...(seesReports
      ? [
          {
            path: '/avance',
            page: t.followUp,
            count: follow?.total ?? null,
            what: say(t.toCall(follow?.total ?? 0)),
            error: followError,
          },
        ]
      : []),
    ...(sells
      ? [
          {
            path: '/ventas',
            page: salesTexts.title,
            count: payments?.waiting ?? null,
            what: t.toConfirm(payments?.waiting ?? 0),
            error: paymentsError,
          },
        ]
      : []),
    ...(attends
      ? [
          {
            path: '/soporte',
            page: support.desk.title,
            count: waiting?.support ?? null,
            what: t.toAnswer(waiting?.support ?? 0),
            error: waitingError,
          },
          {
            path: '/reclamaciones',
            page: support.complaints.title,
            count: waiting?.complaints ?? null,
            what: t.complaints(waiting?.complaints ?? 0),
            error: waitingError,
          },
        ]
      : []),
  ];

  const places = (list: (Place | false)[]) => list.filter((p) => p !== false);
  const groups: [string, Place[]][] = [
    [
      t.groups.people,
      places([
        people && {
          path: '/alumnos',
          name: say(t.students),
          detail: count('STUDENT', t.studentCount),
        },
        people && {
          path: '/docentes',
          name: say(t.teachers),
          detail: count('TEACHER', t.teacherCount),
        },
        seesRoles && { path: '/roles', name: t.roles, detail: say(t.rolesDetail) },
        seesAudit && { path: '/auditoria', name: t.audit, detail: t.auditDetail },
      ]),
    ],
    [
      t.groups.days,
      places([
        { path: '/anuncios', name: t.announcements, detail: say(t.announcementsDetail) },
        families && { path: '/mensajes', name: t.messages, detail: t.messagesDetail },
        { path: '/calendario', name: t.calendar, detail: t.calendarDetail },
        timetable && { path: '/horario', name: t.timetable, detail: say(t.timetableDetail) },
      ]),
    ],
    [
      t.groups.institution,
      places([
        institution && { path: '/apariencia', name: t.appearance, detail: t.appearanceDetail },
        institution && {
          path: '/plantilla',
          name: templateTexts.title,
          detail: say(templateTexts.tile),
        },
        institution && { path: '/cursos/escala', name: t.scale, detail: t.scaleDetail },
        institution && campuses && { path: '/sedes', name: t.campuses, detail: t.campusesDetail },
      ]),
    ],
  ];

  return (
    <div className="grid gap-10">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h1 className="text-4xl font-bold break-words first-letter:uppercase">{today(now)}</h1>
        <p className="text-muted text-lg">{texts.home.hello(name)}</p>
      </header>
      <div
        className={`grid items-start gap-10 ${pending.length > 0 ? 'lg:grid-cols-[3fr_2fr]' : ''}`}
      >
        {pending.length > 0 && <Waiting list={pending} />}
        <ComingUp />
      </div>
      <div className="grid gap-x-10 gap-y-8 md:grid-cols-2 lg:grid-cols-3">
        {groups
          .filter(([, list]) => list.length > 0)
          .map(([title, list]) => (
            <section key={title} className="grid content-start gap-3">
              <h2 className="text-2xl font-bold">{title}</h2>
              <ul className="divide-line border-line divide-y border-y">
                {list.map((place) => (
                  <li key={place.path}>
                    <Link to={place.path} className="group block py-3 no-underline">
                      <span className="text-brand-ink block text-lg leading-snug font-bold group-hover:underline">
                        {place.name}
                      </span>
                      <span className="text-muted block">{place.detail}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
      </div>
    </div>
  );
}

function Waiting({ list }: { list: Pending[] }) {
  const loaded = list.every((p) => p.count !== null);
  const clear = loaded && list.every((p) => p.count === 0);
  return (
    <section
      aria-label={t.pending}
      className="bg-surface border-line grid gap-4 rounded-2xl border p-6 sm:p-8"
    >
      <h2 className="text-3xl leading-tight font-bold">{clear ? t.clear : t.pending}</h2>
      <ul className="divide-line border-line divide-y border-y">
        {list.map((p) => (
          <li key={p.path}>
            <Link to={p.path} className="group flex min-h-16 items-center gap-4 py-2 no-underline">
              <span
                className={`font-display w-12 shrink-0 text-4xl leading-none font-bold tabular-nums ${p.count ? '' : 'text-muted font-normal'}`}
              >
                {p.count ?? '–'}
              </span>
              <span className="grid flex-1 gap-x-6 sm:grid-cols-[1fr_auto] sm:items-baseline">
                <span
                  className={`break-words ${p.count ? 'text-lg font-semibold' : 'text-muted text-lg'}`}
                >
                  {p.count === null ? (p.error ?? texts.loading) : p.what}
                </span>
                <span className="text-brand-ink font-semibold group-hover:underline">{p.page}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
