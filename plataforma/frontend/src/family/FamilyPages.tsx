import { Cancel } from '../ui/Cancel';
import {
  ArrowLeft,
  CalendarCheck,
  Check,
  ChevronRight,
  Circle,
  ClipboardList,
  type LucideIcon,
  TrendingUp,
} from 'lucide-react';
import { PageNote, PageTitle } from '../ui/PageTitle';
import { type ReactNode, useState } from 'react';

import { Calendar } from '../agenda/Calendar';
import { timetable } from '../agenda/schedule';
import { texts as weekTexts } from '../agenda/scheduleTexts';
import { texts as agendaTexts } from '../agenda/texts';
import { ReadOnly, TodayBlocks } from '../agenda/Timetable';
import { icons } from '../courses/icons';
import { texts as courseTexts } from '../courses/texts';
import { ago, plainDay } from '../dates';
import { CourseMarks } from '../grades/MyGrades';
import { AreaList } from '../kinder/Areas';
import { texts as kinderTexts } from '../kinder/texts';
import { messages } from '../messages/api';
import { texts as messageTexts } from '../messages/texts';
import { LatestAnnouncements, ToConfirm } from '../notices/Announcements';
import { navigate } from '../router';
import { useFeature } from '../template';
import { levelOfStudents } from '../theme/level';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Switch } from '../ui/Switch';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import {
  type Child,
  type ChildAreas,
  type ChildAttendance,
  type ChildDay,
  type Family,
  family,
  type Overview,
  type PendingWork,
} from './api';
import { monthlyTexts } from '../sales/monthlyTexts';
import { Payments } from '../sales/MyMonths';
import { HomeGames } from './HomeGames';
import { HomePhotos } from './HomePhotos';
import { texts } from './texts';
import { Cut } from '../ui/Cut';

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
      <PageTitle>{texts.hello(name)}</PageTitle>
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
  if (page === '/horario') return <TimetablePage id={child.id} who={who} />;
  if (page === '/calendario') return <Calendar role="PARENT" child={child.id} />;
  if (page === '/pagos')
    return (
      <section className="grid gap-6">
        <Title who={who}>{monthlyTexts.mine.family}</Title>
        <Payments child={child.id} />
      </section>
    );
  if (page === '/avances' && courseId)
    return <CoursePage key={courseId} id={child.id} who={who} courseId={courseId} />;
  return <WithOverview name={name} child={child} who={who} page={page} />;
}

function TimetablePage({ id, who }: { id: string; who: string }) {
  const [blocks, error] = useLoad((signal) => timetable.ofChild(id, signal), id);
  return (
    <section className="grid gap-6">
      <Title who={who}>{weekTexts.child}</Title>
      <Loaded value={blocks} error={error}>
        {(all) => <ReadOnly blocks={all} />}
      </Loaded>
    </section>
  );
}

function Title({ who, children }: { who: string; children: string }) {
  return (
    <header className="grid gap-1">
      <PageTitle>{children}</PageTitle>
      <PageNote>{who}</PageNote>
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
        <Title who={who}>
          {levelOfStudents() === 'KINDER' ? texts.play.title : texts.work.title}
        </Title>
      ) : page === '/agenda' ? (
        <Title who={who}>{kinderTexts.family.day}</Title>
      ) : (
        <header className="flex items-center gap-4">
          <span
            aria-hidden="true"
            className="bg-brand text-on-brand grid size-15 shrink-0 place-items-center rounded-full text-2xl font-bold"
          >
            {child.first_name.charAt(0)}
            {child.last_name.charAt(0)}
          </span>
          <div className="min-w-0">
            <h1 className="text-4xl leading-tight font-bold break-words">{who}</h1>
            <p className="text-muted">
              {texts.hello(name)}. {texts.about[child.relationship]}.
            </p>
          </div>
        </header>
      )}
      {page === '/' && <ToConfirm />}
      <Loaded value={data} error={error}>
        {(o) =>
          page === '/avances' ? (
            <>
              {o.kinder && <KinderAreas areas={o.kinder.areas} />}
              <Courses courses={o.courses} />
            </>
          ) : page === '/agenda' ? (
            <>
              <Cut shown={o.kinder?.days.length ?? 0} total={o.kinder?.days_total} last />
              <Days days={o.kinder?.days ?? []} />
            </>
          ) : page === '/tareas' ? (
            <>
              {o.kinder && <HomeGames child={child} />}
              {o.kinder && <HomePhotos child={child} />}
              <OtherWork kinder={o.kinder !== null} pending={o.pending} />
            </>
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
  icon: Icon,
  label,
  value,
  detail,
}: {
  to: string;
  icon: LucideIcon;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <li className="bg-page grid">
      <Link to={to} className="hover:bg-soft grid content-start gap-1 px-4 py-3.5 no-underline">
        <span className="text-muted flex items-center gap-2 leading-tight font-medium">
          <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.8} /> {label}
        </span>
        <b className="text-3xl leading-tight font-bold tabular-nums">{value}</b>
        <span className="text-muted leading-tight">{detail}</span>
      </Link>
    </li>
  );
}

const box = 'border-box-line bg-box grid content-start gap-3 rounded-2xl border px-5 py-4.5';

/** Lo último que se habló de este alumno. */
function LastMessage({ student }: { student: string }) {
  const t = texts.home;
  const [threads, error] = useLoad((signal) => messages.list(signal), 'threads');
  const last = threads?.find((one) => one.student_id === student);
  return (
    <section className={box}>
      <h2 className="text-2xl leading-tight font-bold break-words">
        {last ? (last.with ?? messageTexts.office) : t.talk}
      </h2>
      <Loaded value={threads} error={error}>
        {() =>
          last ? (
            <>
              <p className="line-clamp-3 break-words">
                {last.last_mine && <b>{t.you} </b>}
                {last.last}
              </p>
              <p className="text-muted">{ago(last.at)}</p>
            </>
          ) : (
            <p className="text-muted">{t.noTalk}</p>
          )
        }
      </Loaded>
      <Link
        to={last ? `/mensajes/${last.id}` : '/mensajes'}
        className="border-line bg-surface hover:bg-soft rounded-button inline-flex min-h-11 items-center justify-self-start border px-5 font-semibold no-underline"
      >
        {last && last.unread > 0 ? t.read : t.write}
      </Link>
    </section>
  );
}

function Summary({ overview: o }: { overview: Overview }) {
  const talks = useFeature('families');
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
      <ul className="border-line bg-line grid gap-px overflow-hidden rounded-2xl border sm:grid-cols-3">
        <Figure
          to="/asistencia"
          icon={CalendarCheck}
          label={t.attendance}
          value={o.attendance.percent === null ? '–' : `${String(o.attendance.percent)} %`}
          detail={marked ? texts.attended(o.attendance) : t.attendanceNone}
        />
        <Figure
          to="/tareas"
          icon={ClipboardList}
          label={t.pending}
          value={t.pendingCount(open.length)}
          detail={open.length === 0 ? t.upToDate : t.pendingDetail(late)}
        />
        <Figure
          to="/avances"
          icon={TrendingUp}
          label={t.progress}
          value={progress === null ? '–' : `${String(progress)} %`}
          detail={t.progressDetail(o.courses.length)}
        />
      </ul>
      <TodayBlocks student={o.id} />
      {o.kinder && (
        <section className="grid gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="text-2xl font-bold">{kinderTexts.family.dayOf}</h2>
            {o.kinder.days.length > 1 && (
              <Link to="/agenda" className="text-brand-ink font-semibold">
                {kinderTexts.family.all}
              </Link>
            )}
          </div>
          <Days days={o.kinder.days.slice(0, 1)} />
        </section>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={box}>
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
        {talks && <LastMessage student={o.id} />}
      </div>
      <LatestAnnouncements />
    </>
  );
}

function Days({ days }: { days: ChildDay[] }) {
  const { labels, ate, rested, mood, family: t } = kinderTexts;
  if (days.length === 0) return <p className="text-muted text-lg">{t.empty}</p>;
  return (
    <ul className="grid gap-4">
      {days.map((d) => (
        <li
          key={`${d.course}/${d.day}`}
          className="border-line bg-surface grid gap-3 rounded-2xl border p-5"
        >
          <div>
            <h3 className="text-xl font-bold">{plainDay(d.day)}</h3>
            <p className="text-muted">{d.course}</p>
          </div>
          <dl className="grid grid-cols-3 gap-3">
            {[
              [labels.ate, ate[d.ate]],
              [labels.rested, d.rested ? rested.yes : rested.no],
              [labels.mood, mood[d.mood]],
            ].map(([label, value]) => (
              <div key={label} className="bg-soft rounded-xl px-3 py-2">
                <dt className="text-[0.9375rem]">{label}</dt>
                <dd className="font-bold">{value}</dd>
              </div>
            ))}
          </dl>
          {d.note && <p className="break-words whitespace-pre-wrap">{d.note}</p>}
        </li>
      ))}
    </ul>
  );
}

function KinderAreas({ areas }: { areas: ChildAreas[] }) {
  const t = kinderTexts.family;
  return (
    <section className="grid gap-3">
      <h2 className="text-2xl font-bold">{t.areas}</h2>
      <p>{t.noMarks}</p>
      {areas.length === 0 && <p className="text-muted">{t.noAreas}</p>}
      {areas.map((a) => (
        <div key={a.course_id} className="grid gap-3">
          {areas.length > 1 && <h3 className="text-lg font-bold break-words">{a.course}</h3>}
          <AreaList levels={a.levels} />
          {a.comment && (
            <div className="border-line bg-surface grid gap-1 rounded-2xl border p-5">
              <h3 className="font-bold">{t.comment}</h3>
              <p className="break-words whitespace-pre-wrap">{a.comment}</p>
            </div>
          )}
        </div>
      ))}
    </section>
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
              <p className="text-muted text-[0.9375rem] break-words">
                {courseTexts.types[w.type][0]} · {w.course}
              </p>
              <p className={w.state === 'LATE' ? 'text-warn font-semibold' : 'text-[0.9375rem]'}>
                {texts.work.at(w)}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** En kinder las tareas ya están arriba, con su foto: aquí queda lo demás. */
function OtherWork({ kinder, pending }: { kinder: boolean; pending: PendingWork[] }) {
  const rest = kinder ? pending.filter((w) => w.type !== 'TASK') : pending;
  return kinder && rest.length === 0 ? null : <AllWork pending={rest} />;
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
                        <p className="text-muted text-[0.9375rem] break-words">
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
  const [data, error, setData] = useLoad((signal) => family.attendance(id, signal), id);
  const [excusing, setExcusing] = useState<ChildAttendance['days'][number] | null>(null);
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
                          <p className="text-muted text-[0.9375rem]">{marks.counts(c.counts)}</p>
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
                        <p className="text-muted text-[0.9375rem] break-words">
                          {d.course}
                          {d.title && ` · ${d.title}`}
                        </p>
                        {d.excuse?.status === 'PENDING' && (
                          <p className="break-words">{t.sent(d.excuse.reason)}</p>
                        )}
                        {d.excuse?.status === 'REJECTED' && (
                          <p className="text-warn font-semibold">{t.rejected}</p>
                        )}
                      </div>
                      <p
                        className={`font-semibold break-words ${d.status === 'ABSENT' ? 'text-warn' : ''}`}
                      >
                        {marks.marks[d.status]}
                        {d.reason && `: ${d.reason}`}
                      </p>
                      {d.status === 'ABSENT' && d.excuse?.status !== 'PENDING' && (
                        <Button
                          look="plain"
                          aria-label={t.excuseTitle(plainDay(d.date))}
                          onClick={() => setExcusing(d)}
                        >
                          {t.excuse}
                        </Button>
                      )}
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
      {data && typeof data.news === 'boolean' && (
        <NewsSwitch id={id} who={who} on={data.news} onDone={setData} />
      )}
      {excusing && (
        <ExcuseForm
          id={id}
          day={excusing}
          onDone={(next) => {
            setData(next);
            setExcusing(null);
          }}
          onClose={() => setExcusing(null)}
        />
      )}
    </section>
  );
}

/** Los avisos de este hijo: los del otro, y los del otro familiar, no cambian. */
function NewsSwitch({
  id,
  who,
  on,
  onDone,
}: {
  id: string;
  who: string;
  on: boolean;
  onDone: (next: ChildAttendance) => void;
}) {
  const t = texts.attendance;
  const turn = useSubmit(async () => onDone(await family.hear(id, !on)));
  return (
    <div className="grid justify-items-start gap-1">
      <Switch label={t.news(who)} on={on} onChange={() => turn.run()} />
      <p className="text-muted">{t.newsHint}</p>
      {turn.message && <Notice>{turn.message}</Notice>}
    </div>
  );
}

function ExcuseForm({
  id,
  day,
  onDone,
  onClose,
}: {
  id: string;
  day: ChildAttendance['days'][number];
  onDone: (next: ChildAttendance) => void;
  onClose: () => void;
}) {
  const t = texts.attendance;
  const [reason, setReason] = useState('');
  const form = useSubmit(async () => onDone(await family.excuse(id, day.id, reason)));
  return (
    <Dialog title={t.excuseTitle(plainDay(day.date))} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.reason}
          hint={t.excuseHint}
          maxLength={200}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={form.fields.reason}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.send}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
