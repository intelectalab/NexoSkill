import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { ArrowLeft, Check } from 'lucide-react';
import { PageTitle } from '../ui/PageTitle';
import { useEffect, useRef, useState } from 'react';

import { MyAttendance } from '../agenda/Attendance';
import { MarkMine } from '../agenda/MarkMine';
import { StudentChat } from '../ai/chat/StudentChat';
import { MyCertificate } from '../certificates/MyCertificate';
import { dayOf } from '../dates';
import { mine } from '../grades/api';
import { CourseMarks } from '../grades/MyGrades';
import { Quiz } from '../grades/Quiz';
import { Task } from '../grades/Task';
import { onSent } from '../http';
import { isShared, roomOf } from '../participation/api';
import { ItemComments } from '../participation/Comments';
import { SharedView } from '../participation/SharedView';
import { CodeButton, LiveNow } from '../live/LiveNow';
import { MyMocks } from '../mocks/MyMocks';
import { inCourse, PlaceContext } from '../practice/place';
import { PracticePages } from '../practice/PracticePages';
import { Activity } from '../questions/Activity';
import { hrefOf, navigate } from '../router';
import { PackageItem } from '../scorm/PackageItem';
import { ToolItem } from '../tools/ToolItem';
import { useGuest } from '../teachers/guest';
import { texts as moduleTexts } from '../sales/moduleTexts';
import { ModuleToPay } from '../sales/PayModule';
import { useFeature, useSay } from '../template';
import { useCourseLevel } from '../theme/level';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { Ring } from '../ui/Ring';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { learn, type LearnCourse, type MyCourse, type Waiting } from './api';
import { ALONE, Content } from './Content';
import { CourseBand } from './CourseBand';
import { CourseCard } from './CourseCard';
import { cardGrid } from './facts';
import { PathsLink } from './MyPaths';
import { OpenCourses } from './OpenCourses';
import { PracticeItem } from './PracticeItem';
import { columns, CourseIndex, SectionBox } from './sections';
import { StepNav, StepsBar } from './StepNav';
import { openItem, SectionItems } from './SectionItems';
import { SelfModules } from './SelfModules';
import { countOf, placeOf, resumeAt, started } from './steps';
import { MyClasses, MyClassmates } from './LearnGroup';
import { useCourseTab } from './tabs';
import { texts } from './texts';
import { useOpenings } from './useOpenings';

const t = texts.learn;

function go(path: string) {
  return (event: { preventDefault: () => void }) => {
    event.preventDefault();
    navigate(path);
  };
}

export function MyCourses() {
  const say = useSay();
  const [shown, error, setShown] = useLoad((signal) => learn.mine(signal), 'list');
  const [joining, setJoining] = useState(false);
  const guest = useGuest();
  const mocks = useFeature('mocks');
  const list = shown?.data.filter((c) => mocks || c.mode !== 'MOCKS') ?? null;
  return (
    <section className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle>{say(t.title)}</PageTitle>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <PathsLink />
          {list !== null && list.length > 0 && <CodeButton />}
          {shown?.can_join && !guest && (
            <Button look="plain" onClick={() => setJoining(true)}>
              {t.join}
            </Button>
          )}
        </div>
      </div>
      {error && <Notice>{error}</Notice>}
      {list === null ? (
        !error && <p role="status">{texts.loading}</p>
      ) : list.length === 0 ? (
        <Empty>{t.empty}</Empty>
      ) : (
        <ul className={cardGrid}>
          {list.map((c) => (
            <li key={c.id}>
              <Mine course={c} />
            </li>
          ))}
        </ul>
      )}
      {shown && !guest && (
        <OpenCourses
          courses={(shown.open ?? []).filter((c) => mocks || c.mode !== 'MOCKS')}
          waiting={shown.waiting ?? []}
          onWait={(waiting) => setShown({ ...shown, waiting })}
        />
      )}
      {(shown?.waiting ?? []).length > 0 && (
        <section className="grid gap-3">
          <h2 className="text-2xl font-bold">{t.waiting}</h2>
          <ul className="sheet divide-line divide-y">
            {shown?.waiting?.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="grid min-w-0">
                  <span className="text-lg font-bold break-words">{w.title}</span>
                  <span className="text-muted">
                    {w.alone ? t.place(w.place) : t.placeToBuy(w.place)}
                  </span>
                </span>
                <Button
                  look="plain"
                  aria-label={`${t.leaveWait}: ${w.title}`}
                  onClick={() =>
                    void learn
                      .leaveWait(w.id)
                      .then(() =>
                        setShown({
                          ...shown,
                          waiting: shown.waiting?.filter((other) => other.id !== w.id) ?? [],
                        }),
                      )
                      .catch(() => undefined)
                  }
                >
                  {t.leaveWait}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {joining && (
        <Join
          onWait={(waiting) => {
            if (shown) setShown({ ...shown, waiting });
            setJoining(false);
          }}
          onClose={() => setJoining(false)}
        />
      )}
    </section>
  );
}

function Mine({ course: c }: { course: MyCourse }) {
  const say = useSay();
  const { done = 0, of = 0 } = c.activities ?? {};
  const locked = c.shut ? t.locked(c.shut) : null;
  const only = c.mode === 'MOCKS';
  const over = !c.shut && c.ends_on != null && c.ends_on < dayOf();
  return (
    <CourseCard course={c} to={`/cursos/${c.id}`}>
      <span className="flex items-center gap-3">
        {!only && <Ring label={t.progress(c.progress)} percent={c.progress} />}
        <span className="text-muted grid min-w-0 text-[0.9375rem]">
          {only && <span>{texts.card.mocks}</span>}
          {of > 0 && !only && <span className="tabular-nums">{t.doneOf(done, of)}</span>}
          {(c.teachers ?? []).length > 0 && (
            <span className="break-words">{c.teachers?.join(', ')}</span>
          )}
        </span>
      </span>
      {c.on_hold && (
        <span className="text-warn font-semibold">
          {c.hold_month ? t.pausedShort : t.onHoldShort}
        </span>
      )}
      {c.on_trial && <span className="font-semibold">{say(t.onTrialShort)}</span>}
      {locked && <span className="font-semibold">{locked}</span>}
      {over && <span className="font-semibold">{texts.list.over}</span>}
      {c.next && !over && <span className="break-words">{t.follows(c.next.title)}</span>}
      {/* Toda la tarjeta es el enlace: esto solo dice qué pasa al tocarla */}
      {!c.shut && (
        <span
          aria-hidden="true"
          className="bg-brand text-on-brand rounded-button mt-1 justify-self-start px-4 py-2 font-semibold"
        >
          {only
            ? t.seeMocks
            : c.next === null || over
              ? say(t.lookAgain)
              : done > 0
                ? t.keepOn
                : t.begin}
        </span>
      )}
    </CourseCard>
  );
}

function Join({ onWait, onClose }: { onWait: (waiting: Waiting[]) => void; onClose: () => void }) {
  const say = useSay();
  const [key, setKey] = useState('');
  const form = useSubmit(async () => {
    const { id } = await learn.join(key);
    navigate(`/cursos/${id}`);
  });
  const wait = useSubmit(async () => onWait(await learn.wait(key)));
  return (
    <Dialog title={t.join} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        <p className="text-muted">{say(t.joinDetail)}</p>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.key}
          value={key}
          maxLength={40}
          autoComplete="off"
          onChange={(e) => {
            setKey(e.target.value);
            form.clear();
          }}
          error={wait.fields.key ?? form.fields.key}
        />
        {form.fields.full && (
          <div className="grid justify-items-start gap-3">
            <p>{t.waitDetail}</p>
            {wait.message && <Notice>{wait.message}</Notice>}
            <Button disabled={wait.busy} onClick={wait.run}>
              {t.wait}
            </Button>
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          <Button
            type="submit"
            look={form.fields.full ? 'plain' : 'main'}
            disabled={form.busy || key.trim() === ''}
          >
            {say(t.joinAction)}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}

/** El curso entero está cerrado, o ya terminó: se dice una vez, arriba. */
function Dates({ course }: { course: LearnCourse }) {
  const say = useSay();
  const { shut, ends_on, last_day = null } = course;
  const note =
    shut?.reason === 'STARTS'
      ? t.startsNote(shut.at)
      : shut?.reason === 'ENDED'
        ? t.endedNote(shut.at)
        : ends_on != null && ends_on < dayOf()
          ? t.overNote(last_day)
          : last_day !== null && ends_on == null
            ? t.until(last_day)
            : null;
  return note && <p className="bg-soft rounded-2xl p-5">{say(note)}</p>;
}

type Tab = keyof typeof t.tabs;

export function CourseView({ id }: { id: string }) {
  const say = useSay();
  const on = {
    practice: useFeature('practice'),
    mocks: useFeature('mocks'),
    certificate: useFeature('certificates'),
    timetable: useFeature('timetable'),
  };
  const [pick, setTab] = useCourseTab<Tab>(id);
  const [shown, error, setShown] = useLoad((signal) => learn.course(id, signal), id);
  const opened = useOpenings(shown, setShown);
  useCourseLevel(id, shown?.level);

  if (shown === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;

  // Una pestaña sin nada no se muestra. El que es solo de simulacros no tiene clases, notas ni certificado
  const only = shown.mode === 'MOCKS';
  const has: Record<Tab, boolean> = {
    content: !only,
    practice: on.practice && shown.practice === true,
    mocks: only || (on.mocks && shown.mocks === true),
    marks: !only,
    classes: !only && (shown.classes === true || (on.timetable && shown.timetable === true)),
    mates: !only && shown.people === true,
    certificate: on.certificate && !only,
  };
  const tabs = (Object.keys(t.tabs) as Tab[])
    .filter((key) => has[key])
    .map((key) => ({ key, label: t.tabs[key] }));
  const tab = pick(tabs);
  return (
    <section>
      <CourseBand
        title={shown.title}
        back={say(t.backAll)}
        art={shown}
        lines={shown.teachers?.length ? [shown.teachers.join(', ')] : []}
        aside={!only && <Ring band label={t.progress(shown.progress)} percent={shown.progress} />}
        tabs={tabs}
        tab={tab}
        onTab={setTab}
      />
      <p
        role="status"
        className={opened ? 'bg-ok-soft text-ok mb-5 rounded-2xl p-5 font-semibold' : 'sr-only'}
      >
        {opened && moduleTexts.learn.opened(opened)}
      </p>
      <div className="mb-5 empty:hidden">
        <LiveNow course={id} />
      </div>
      <div className="mb-5 empty:hidden">
        <StudentChat course={id} />
      </div>
      {tab === 'content' && <LearnerContent course={shown} />}
      {tab === 'practice' && <PracticePages place={inCourse(id)} />}
      {tab === 'mocks' && (
        <div className="grid gap-4">
          {only && <Dates course={shown} />}
          {!shown.shut && <MyMocks course={id} />}
        </div>
      )}
      {tab === 'marks' && <MyMarks courseId={id} />}
      {tab === 'classes' && <MyClasses courseId={id} />}
      {tab === 'mates' && <MyClassmates courseId={id} />}
      {tab === 'certificate' && <MyCertificate courseId={id} />}
    </section>
  );
}

function MyMarks({ courseId }: { courseId: string }) {
  const [marks, error] = useLoad((signal) => mine.course(courseId, signal), courseId);
  return (
    <div className="grid gap-6">
      <Loaded value={marks} error={error}>
        {(shown) => <CourseMarks shown={shown} />}
      </Loaded>
    </div>
  );
}

/** El contenido del curso como lo ve el alumno. Con `onLook`, lo mira un docente: nada se abre ni se registra. */
export function LearnerContent({
  course,
  onLook,
}: {
  course: LearnCourse;
  onLook?: (item: string) => void;
}) {
  const say = useSay();
  const { id } = course;
  const resume = resumeAt(course);
  const sells = useFeature('sales');
  // A su ritmo, las cajas de los módulos ya son el índice
  const self = course.mode === 'SELF';
  return (
    <div className={self ? 'grid' : columns}>
      {!self && (
        <CourseIndex
          sections={course.sections.map((s) => ({
            ...s,
            items: s.items.filter((i) => i.type !== 'LABEL'),
          }))}
        />
      )}
      <div className="grid content-start gap-4">
        {course.summary && (
          <div className="text-lg">
            <RichText text={course.summary} />
          </div>
        )}
        <Dates course={course} />
        {course.on_hold && (
          <div className="bg-warn-soft text-warn grid justify-items-start gap-1 rounded-2xl p-5">
            <p>{say(course.hold_month ? t.paused : t.onHold)}</p>
            {course.hold_month ? (
              <Link to="/pagos" className="inline-flex min-h-11 items-center font-semibold">
                {t.payments}
              </Link>
            ) : sells ? (
              <Link
                to="/catalogo/compras"
                className="inline-flex min-h-11 items-center font-semibold"
              >
                {t.pay}
              </Link>
            ) : null}
          </div>
        )}
        {course.on_trial && (
          <div className="bg-soft grid justify-items-start gap-1 rounded-2xl p-5">
            <p>{say(t.onTrial)}</p>
            <Link
              to="/catalogo"
              className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
            >
              {say(t.buy)}
            </Link>
          </div>
        )}
        {!course.on_trial && !onLook && <MarkMine course={id} />}
        {resume && !self && (
          <Button
            className="max-w-full justify-self-start py-2 text-left break-words"
            onClick={() => openItem(id, resume.id, onLook)}
          >
            {started(course) ? t.resume(resume.title) : t.start}
          </Button>
        )}
        {!course.on_trial && !onLook && <MyAttendance courseId={id} />}
        {self && <SelfModules course={course} onLook={onLook} />}
        {(self ? [] : course.sections).map((section) => {
          const { done, total } = countOf(section);
          const { module = null, items } = section;
          // Pagado, pero el curso aún no empieza: lo dice cada elemento, no «Abierto»
          const shut =
            items.some((i) => i.type !== 'LABEL') &&
            items.every((i) => i.type === 'LABEL' || i.lock);
          const at = module?.reason === 'OPEN' && shut ? null : module;
          const waits = at?.reason === 'MODULE' || at?.reason === 'PREVIOUS';
          return (
            <SectionBox
              key={section.id}
              title={section.title}
              count={total > 0 ? t.counted(done, total) : null}
              state={
                at && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[0.9375rem] font-semibold ${at.reason === 'DONE' ? 'bg-ok-soft text-ok' : waits ? 'bg-warn-soft text-warn' : 'bg-chip text-brand-ink'}`}
                  >
                    {at.reason === 'DONE' || at.reason === 'OPEN'
                      ? t.module[at.reason]
                      : at.reason === 'MODULE'
                        ? moduleTexts.learn.short(at)
                        : t.locked(at)}
                  </span>
                )
              }
            >
              {at?.reason === 'MODULE' && (
                <ModuleToPay
                  lock={at}
                  more={t.alsoAsks(at)}
                  of={sells && !onLook ? section.title : null}
                />
              )}
              <SectionItems
                courseId={id}
                section={section}
                current={resume?.id}
                quiet={waits}
                onLook={onLook}
              />
            </SectionBox>
          );
        })}
      </div>
    </div>
  );
}

/** El curso alrededor de lo que se está viendo. Se vuelve a pedir cuando el alumno envía algo, hasta que quede terminado. */
function useCourseAround(courseId: string, itemId: string, ready: boolean) {
  const [course, setCourse] = useState<LearnCourse | null>(null);
  const [failed, setFailed] = useState(false);
  const done =
    course?.sections.some((s) => s.items.some((i) => i.id === itemId && i.done)) ?? false;
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    // Sin esto la lección se ve igual: solo no dice qué sigue
    const load = () =>
      learn.course(courseId, controller.signal).then(
        (next) => {
          if (!controller.signal.aborted) setCourse(next);
        },
        () => {
          if (!controller.signal.aborted) setFailed(true);
        },
      );
    if (!done) void load();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = done
      ? undefined
      : onSent(() => {
          clearTimeout(timer);
          timer = setTimeout(() => void load(), 400);
        });
    return () => {
      controller.abort();
      clearTimeout(timer);
      stop?.();
    };
  }, [courseId, itemId, ready, done]);
  return { course, setCourse, failed };
}

export function ItemView({ courseId, itemId }: { courseId: string; itemId: string }) {
  const [item, error] = useLoad(
    (signal) => learn.item(courseId, itemId, signal),
    `${courseId}/${itemId}`,
  );
  useCourseLevel(courseId, item?.level);
  const { course, setCourse, failed } = useCourseAround(courseId, itemId, item !== null);
  useOpenings(course, setCourse);
  const [done, setDone] = useState(false);
  const [page, setPage] = useState(0);
  const after = useRef<string | null>(null);
  const mark = useSubmit(async () => {
    const next = await learn.done(courseId, itemId);
    setCourse(next);
    setDone(true);
    // Si al terminarlo se cierra la sección, primero se le dice; si no, pasa directo a lo que sigue
    const now = placeOf(next, itemId);
    if (now?.next && now.next.id === after.current && !now.next.lock && !now.nextSection)
      navigate(`/cursos/${courseId}/${now.next.id}`);
  });

  // Un libro se da por leído al llegar al último capítulo
  const read =
    item?.completion === 'READ' &&
    !item.done &&
    !done &&
    page >= (item.content.pages?.length ?? 1) - 1;
  useEffect(() => {
    if (!read) return;
    learn.done(courseId, itemId).then(
      (next) => {
        setCourse(next);
        setDone(true);
      },
      // Sin red, se vuelve a intentar al pasar de capítulo
      () => undefined,
    );
  }, [read, page, courseId, itemId, setCourse]);

  const back = (
    <a
      href={hrefOf(`/cursos/${courseId}`)}
      onClick={go(`/cursos/${courseId}`)}
      className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
    >
      <ArrowLeft aria-hidden="true" className="size-5" /> {t.back}
    </a>
  );
  if (item === null)
    return (
      <section className="grid gap-6">
        {back}
        {error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>}
      </section>
    );

  const place = course && placeOf(course, itemId);
  const finished =
    item.done || done || (place?.steps.some((s) => s.id === itemId && s.done) ?? false);
  return (
    <section className="mx-auto grid w-full max-w-5xl gap-6">
      {back}
      {place && <StepsBar place={place} />}
      <PageTitle>{item.title}</PageTitle>
      {item.type === 'QUIZ' ? (
        <Quiz courseId={courseId} itemId={itemId} />
      ) : item.type === 'TASK' ? (
        <Task courseId={courseId} itemId={itemId} />
      ) : isShared(item.type) ? (
        <SharedView type={item.type} title={item.title} courseId={courseId} itemId={itemId} />
      ) : item.content.practice ? (
        <>
          {item.content.text && <RichText text={item.content.text} />}
          <PlaceContext value={inCourse(courseId)}>
            <PracticeItem practice={item.content.practice} done={finished} />
          </PlaceContext>
        </>
      ) : item.type === 'SCORM' ? (
        <PackageItem courseId={courseId} itemId={itemId} title={item.title} />
      ) : item.type === 'EXTERNAL' ? (
        <ToolItem courseId={courseId} itemId={itemId} />
      ) : item.type === 'CERTIFICATE' ? (
        <MyCertificate courseId={courseId} setting={item.content.certificate_id ?? null} />
      ) : item.content.activity ? (
        <Activity courseId={courseId} itemId={itemId} initial={item.content.activity} />
      ) : (
        <Content
          item={item}
          page={page}
          setPage={setPage}
          zip={hrefOf(`/api/v1/learn/courses/${courseId}/items/${item.id}/zip`)}
          apart={`${location.pathname}?${ALONE}`}
        />
      )}
      {item.completion === 'READ' && !finished && <p className="text-muted">{t.toRead}</p>}
      {(item.completion === 'MANUAL' || item.completion === 'READ') && finished && (
        <p className="text-ok flex items-center gap-2 font-semibold" role="status">
          <Check aria-hidden="true" />
          {t.done}
        </p>
      )}
      {mark.message && <Notice>{mark.message}</Notice>}
      {course && place ? (
        <StepNav
          course={course}
          place={place}
          done={finished}
          busy={mark.busy}
          onDone={
            item.completion === 'MANUAL' && !finished
              ? (then) => {
                  after.current = then?.id ?? null;
                  mark.run();
                }
              : null
          }
        />
      ) : (
        failed &&
        item.completion === 'MANUAL' &&
        !finished && (
          <Button className="justify-self-start" onClick={mark.run} disabled={mark.busy}>
            {t.markDone}
          </Button>
        )
      )}
      {item.comments && <ItemComments path={roomOf('comments', courseId, itemId)} />}
    </section>
  );
}
