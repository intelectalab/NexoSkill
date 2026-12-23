import { ArrowLeft, Check, ChevronRight, Circle } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { texts as agendaTexts } from '../agenda/texts';
import { icons } from '../courses/icons';
import { texts as courseTexts } from '../courses/texts';
import { plainDay } from '../dates';
import { CourseMarks } from '../grades/MyGrades';
import { LatestAnnouncements } from '../notices/Announcements';
import { navigate } from '../router';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { type Child, type Family, family, type Overview, type PendingWork } from './api';
import { texts } from './texts';

const list = 'border-line bg-surface divide-line divide-y rounded-2xl border';
const row = 'flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4';

const KEY = 'family-child';
const remembered = () => {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
};
const remember = (id: string) => {
  try {
    sessionStorage.setItem(KEY, id);
  } catch {
    // Sin permiso para guardar, al recargar vuelve al primero
  }
};

/** Todo lo de una familia, sobre el alumno elegido. Al cambiar de pantalla se queda el mismo. */
export function FamilyPages({
  name,
  page,
  courseId,
}: {
  name: string;
  page: string;
  courseId: string | undefined;
}) {
  const [mine, error] = useLoad((signal) => family.mine(signal), 'mine');
  const [chosen, setChosen] = useState(remembered);
  return (
    <Loaded value={mine} error={error}>
      {({ children, waiting }) => {
        const child = children.find((c) => c.id === chosen) ?? children[0];
        if (!child) return <Nobody name={name} waiting={waiting} />;
        return (
          <div className="grid gap-8">
            {children.length > 1 && (
              <Picker
                all={children}
                chosen={child.id}
                onPick={(id) => {
                  remember(id);
                  setChosen(id);
                  // El otro puede no estar en ese curso
                  if (courseId) navigate('/avances');
                }}
              />
            )}
            {/* La clave descarta lo del anterior: nunca se ve el nombre de uno con las notas del otro */}
            <Screen key={child.id} name={name} child={child} page={page} courseId={courseId} />
            {page === '/' && waiting > 0 && <p className="text-muted">{texts.oneMore(waiting)}</p>}
          </div>
        );
      }}
    </Loaded>
  );
}

function Nobody({ name, waiting }: { name: string; waiting: number }) {
  return (
    <section className="grid gap-6">
      <h1 className="text-4xl font-bold break-words">{texts.hello(name)}</h1>
      <div className="border-line bg-surface grid gap-2 rounded-2xl border p-5 sm:p-8">
        <h2 className="text-2xl font-bold">{texts.waitingTitle}</h2>
        <p className="text-lg">{waiting > 0 ? texts.waiting : texts.nobody}</p>
      </div>
    </section>
  );
}

function Picker({
  all,
  chosen,
  onPick,
}: {
  all: Family['children'];
  chosen: string;
  onPick: (id: string) => void;
}) {
  return (
    <div role="group" aria-label={texts.pick} className="flex flex-wrap gap-2">
      {all.map((c) => (
        <Button
          key={c.id}
          look={c.id === chosen ? 'main' : 'plain'}
          aria-pressed={c.id === chosen}
          onClick={() => onPick(c.id)}
        >
          {c.first_name}
        </Button>
      ))}
    </div>
  );
}

function Screen({
  name,
  child,
  page,
  courseId,
}: {
  name: string;
  child: Child;
  page: string;
  courseId: string | undefined;
}) {
  const who = `${child.first_name} ${child.last_name}`;
  if (page === '/asistencia') return <AttendancePage id={child.id} who={who} />;
  if (page === '/avances' && courseId)
    return <CoursePage key={courseId} id={child.id} who={who} courseId={courseId} />;
  return <WithOverview name={name} child={child} who={who} page={page} />;
}

function Title({ who, children }: { who: string; children: string }) {
  return (
    <header className="grid gap-1">
      <h1 className="text-4xl font-bold break-words">{children}</h1>
      <p className="text-muted text-lg break-words">{who}</p>
    </header>
  );
}

function WithOverview({
  name,
  child,
  who,
  page,
}: {
  name: string;
  child: Child;
  who: string;
  page: string;
}) {
  const [data, error] = useLoad((signal) => family.child(child.id, signal), page);
  return (
    <section className="grid gap-8">
      {page === '/avances' ? (
        <Title who={who}>{texts.progress.title}</Title>
      ) : page === '/tareas' ? (
        <Title who={who}>{texts.work.title}</Title>
      ) : (
        <header className="grid gap-1">
          <p className="text-muted text-lg">{texts.hello(name)}</p>
          <h1 className="text-4xl font-bold break-words">{who}</h1>
          <p className="text-muted">{texts.about[child.relationship]}</p>
        </header>
      )}
      <Loaded value={data} error={error}>
        {(o) =>
          page === '/avances' ? (
            <Courses courses={o.courses} />
          ) : page === '/tareas' ? (
            <AllWork pending={o.pending} />
          ) : (
            <Summary overview={o} />
          )
        }
      </Loaded>
    </section>
  );
}

function Figure({
  to,
  label,
  value,
  detail,
}: {
  to: string;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <li>
      <Link
        to={to}
        className="border-line bg-surface hover:border-brand-ink grid h-full content-start gap-1 rounded-2xl border-2 p-5 no-underline"
      >
        <span className="font-semibold">{label}</span>
        <span className="text-4xl font-bold tabular-nums">{value}</span>
        <span className="text-muted">{detail}</span>
      </Link>
    </li>
  );
}

function Summary({ overview: o }: { overview: Overview }) {
  const t = texts.home;
  const open = o.pending.filter((w) => w.state !== 'CLOSED');
  const late = open.filter((w) => w.state === 'LATE').length;
  const counted = o.courses.filter((c) => c.required > 0);
  const progress =
    counted.length === 0
      ? null
      : Math.round(counted.reduce((sum, c) => sum + c.percent, 0) / counted.length);
  const marked = o.attendance.percent !== null || o.attendance.EXCUSED > 0;
  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-3">
        <Figure
          to="/asistencia"
          label={t.attendance}
          value={o.attendance.percent === null ? '–' : `${String(o.attendance.percent)} %`}
          detail={marked ? texts.attended(o.attendance) : t.attendanceNone}
        />
        <Figure
          to="/tareas"
          label={t.pending}
          value={t.pendingCount(open.length)}
          detail={open.length === 0 ? t.upToDate : t.pendingDetail(late)}
        />
        <Figure
          to="/avances"
          label={t.progress}
          value={progress === null ? '–' : `${String(progress)} %`}
          detail={t.progressDetail(o.courses.length)}
        />
      </ul>
      <div className="grid gap-10 lg:grid-cols-2">
        <section className="grid content-start gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="text-2xl font-bold">{t.next}</h2>
            {open.length > 5 && (
              <Link to="/tareas" className="text-brand-ink font-semibold">
                {t.all}
              </Link>
            )}
          </div>
          {open.length === 0 ? (
            <p className="text-muted">{texts.work.empty}</p>
          ) : (
            <WorkList work={open.slice(0, 5)} />
          )}
        </section>
        <LatestAnnouncements />
      </div>
    </>
  );
}

function WorkList({ work }: { work: PendingWork[] }) {
  return (
    <ul className={list}>
      {work.map((w) => {
        const Icon = icons[w.type];
        return (
          <li key={w.id} className={row}>
            <Icon aria-hidden="true" className="text-brand-ink size-6 shrink-0" />
            <div className="min-w-0 flex-1 basis-48">
              <p className="font-semibold break-words">{w.title}</p>
              <p className="text-muted text-[15px] break-words">
                {courseTexts.types[w.type][0]} · {w.course}
              </p>
              <p className={w.state === 'LATE' ? 'text-warn font-semibold' : 'text-[15px]'}>
                {texts.work.at(w)}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function AllWork({ pending }: { pending: PendingWork[] }) {
  const open = pending.filter((w) => w.state !== 'CLOSED');
  const closed = pending.filter((w) => w.state === 'CLOSED');
  return (
    <>
      <p className="bg-soft rounded-xl px-4 py-3">{texts.work.detail}</p>
      {open.length === 0 ? <p className="text-lg">{texts.work.empty}</p> : <WorkList work={open} />}
      {closed.length > 0 && (
        <section className="grid gap-3">
          <h2 className="text-2xl font-bold">{texts.work.closed}</h2>
          <WorkList work={closed} />
        </section>
      )}
    </>
  );
}

function Courses({ courses }: { courses: Overview['courses'] }) {
  const t = texts.progress;
  if (courses.length === 0) return <p className="text-muted text-lg">{t.empty}</p>;
  return (
    <ul className={list}>
      {courses.map((c) => (
        <li key={c.id}>
          <Link
            to={`/avances/${c.id}`}
            className="hover:bg-soft flex min-h-20 items-center gap-4 px-5 py-4 no-underline"
          >
            <span className="grid min-w-0 flex-1 gap-2">
              <span className="block text-xl font-bold break-words">{c.title}</span>
              {c.required > 0 && (
                <span aria-hidden="true" className="bg-soft block h-2 overflow-hidden rounded-full">
                  <span
                    className="bg-brand block h-full rounded-full"
                    style={{ width: `${String(c.percent)}%` }}
                  />
                </span>
              )}
              <span className="text-muted block">{t.finished(c.finished, c.required)}</span>
            </span>
            {c.final && (
              <span
                className={`shrink-0 text-2xl font-bold tabular-nums ${c.final.passes ? '' : 'text-bad'}`}
              >
                {c.final.shown}
              </span>
            )}
            <ChevronRight aria-hidden="true" className="text-muted size-5 shrink-0" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function CoursePage({ id, who, courseId }: { id: string; who: string; courseId: string }) {
  const t = texts.progress;
  const [data, error] = useLoad((signal) => family.course(id, courseId, signal), courseId);
  return (
    <section className="grid gap-6">
      <Link
        to="/avances"
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {t.title}
      </Link>
      <Loaded value={data} error={error}>
        {({ grades, work }) => (
          <>
            <Title who={who}>{grades.title}</Title>
            {grades.items.length === 0 ? (
              <p className="text-muted">{t.noMarks}</p>
            ) : (
              <section className="grid gap-4" aria-label={t.marks}>
                <CourseMarks shown={grades} theirs />
              </section>
            )}
            {work.length > 0 && (
              <section className="grid gap-3">
                <h2 className="text-2xl font-bold">{t.done}</h2>
                <ul className={list}>
                  {work.map((w) => (
                    <li key={w.id} className={row}>
                      <State done={w.done} />
                      <div className="min-w-0 flex-1 basis-48">
                        <p className="font-semibold break-words">{w.title}</p>
                        <p className="text-muted text-[15px] break-words">
                          {courseTexts.types[w.type][0]} · {w.section}
                          {!w.required && ` · ${t.optional}`}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </Loaded>
    </section>
  );
}

function State({ done }: { done: boolean }): ReactNode {
  const Icon = done ? Check : Circle;
  return (
    <>
      <Icon
        aria-hidden="true"
        className={`size-6 shrink-0 ${done ? 'text-ok' : 'text-muted opacity-60'}`}
      />
      <span className="sr-only">{done ? texts.progress.isDone : texts.progress.notDone}:</span>
    </>
  );
}

const STEP = 30;

function AttendancePage({ id, who }: { id: string; who: string }) {
  const t = texts.attendance;
  const marks = agendaTexts.attendance;
  const [data, error] = useLoad((signal) => family.attendance(id, signal), id);
  const [shown, setShown] = useState(STEP);
  return (
    <section className="grid gap-8">
      <Title who={who}>{t.title}</Title>
      <Loaded value={data} error={error}>
        {({ total, courses, days }) =>
          days.length === 0 ? (
            <p className="text-muted text-lg">{t.empty}</p>
          ) : (
            <>
              <div className="border-line bg-surface grid gap-1 rounded-2xl border p-5 sm:p-8">
                {total.percent !== null && (
                  <p className="text-4xl font-bold tabular-nums">{marks.percent(total.percent)}</p>
                )}
                <p className="text-lg">{texts.attended(total)}</p>
                <p className="text-muted">{marks.counts(total)}</p>
              </div>
              {courses.length > 1 && (
                <section className="grid gap-3">
                  <h2 className="text-2xl font-bold">{t.byCourse}</h2>
                  <ul className={list}>
                    {courses.map((c) => (
                      <li key={c.id} className={row}>
                        <div className="min-w-0 flex-1 basis-48">
                          <p className="font-semibold break-words">{c.title}</p>
                          <p className="text-muted text-[15px]">{marks.counts(c.counts)}</p>
                        </div>
                        {c.counts.percent !== null && (
                          <p className="text-lg font-bold tabular-nums">
                            {marks.percent(c.counts.percent)}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <section className="grid gap-3">
                <h2 className="text-2xl font-bold">{t.days}</h2>
                <ul className={list}>
                  {days.slice(0, shown).map((d) => (
                    <li key={d.id} className={row}>
                      <div className="min-w-0 flex-1 basis-48">
                        <p className="font-semibold">{plainDay(d.date)}</p>
                        <p className="text-muted text-[15px] break-words">
                          {d.course}
                          {d.title && ` · ${d.title}`}
                        </p>
                      </div>
                      <p
                        className={`font-semibold break-words ${d.status === 'ABSENT' ? 'text-warn' : ''}`}
                      >
                        {marks.marks[d.status]}
                        {d.reason && `: ${d.reason}`}
                      </p>
                    </li>
                  ))}
                </ul>
                {days.length > shown && (
                  <Button
                    look="plain"
                    className="justify-self-start"
                    onClick={() => setShown(shown + STEP)}
                  >
                    {t.more}
                  </Button>
                )}
              </section>
            </>
          )
        }
      </Loaded>
    </section>
  );
}
