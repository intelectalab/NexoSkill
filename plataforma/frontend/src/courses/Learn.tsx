import { ArrowLeft, Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { MyAttendance } from '../agenda/Attendance';
import { MyCertificate } from '../certificates/MyCertificate';
import { mine } from '../grades/api';
import { CourseMarks } from '../grades/MyGrades';
import { Quiz } from '../grades/Quiz';
import { Task } from '../grades/Task';
import { onSent } from '../http';
import { isShared } from '../participation/api';
import { SharedView } from '../participation/SharedView';
import { Activity } from '../questions/Activity';
import { hrefOf, navigate } from '../router';
import { useFeature, useSay } from '../template';
import { useCourseLevel } from '../theme/level';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { Ring } from '../ui/Ring';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { learn, type LearnCourse } from './api';
import { Content } from './Content';
import { CourseBand } from './CourseBand';
import { CourseRow } from './CourseRow';
import { PathsLink } from './MyPaths';
import { PracticeItem } from './PracticeItem';
import { columns, CourseIndex, ItemLine, SectionBox } from './sections';
import { StepNav, StepsBar } from './StepNav';
import { countOf, placeOf, resumeAt, started } from './steps';
import { useCourseTab } from './tabs';
import { texts } from './texts';

const t = texts.learn;

function go(path: string) {
  return (event: { preventDefault: () => void }) => {
    event.preventDefault();
    navigate(path);
  };
}

function Progress({ value }: { value: number }) {
  return (
    <div className="grid gap-1">
      <span className="text-muted text-[15px] tabular-nums">{t.progress(value)}</span>
      <span
        className="bg-line block h-1.5 overflow-hidden"
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t.progress(value)}
      >
        <span className="bg-ok block h-full" style={{ width: `${String(value)}%` }} />
      </span>
    </div>
  );
}

export function MyCourses() {
  const say = useSay();
  const [list, error] = useLoad((signal) => learn.list(signal), 'list');
  return (
    <section className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl font-bold">{say(t.title)}</h1>
        <PathsLink />
      </div>
      {error && <Notice>{error}</Notice>}
      {list === null ? (
        !error && <p role="status">{texts.loading}</p>
      ) : list.length === 0 ? (
        <p className="text-muted text-lg">{t.empty}</p>
      ) : (
        <ul className="divide-line border-line divide-y border-y">
          {list.map((c) => (
            <CourseRow
              key={c.id}
              course={c}
              end={
                <span className="sm:w-44">
                  <Progress value={c.progress} />
                </span>
              }
            >
              {c.on_hold && <span className="text-warn font-semibold">{t.onHoldShort}</span>}
              {c.on_trial && <span className="font-semibold">{say(t.onTrialShort)}</span>}
            </CourseRow>
          ))}
        </ul>
      )}
    </section>
  );
}

type Tab = 'content' | 'marks' | 'certificate';

export function CourseView({ id }: { id: string }) {
  const say = useSay();
  const certificates = useFeature('certificates');
  const [pick, setTab] = useCourseTab<Tab>(id);
  const [shown, error] = useLoad((signal) => learn.course(id, signal), id);
  useCourseLevel(id, shown?.level);

  if (shown === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;

  const tabs = (Object.keys(t.tabs) as Tab[])
    .filter((key) => key !== 'certificate' || certificates)
    .map((key) => ({ key, label: t.tabs[key] }));
  const tab = pick(tabs);
  return (
    <section>
      <CourseBand
        title={shown.title}
        back={say(t.backAll)}
        cover={shown.cover}
        lines={shown.teachers?.length ? [shown.teachers.join(', ')] : []}
        aside={<Ring band label={t.progress(shown.progress)} percent={shown.progress} />}
        tabs={tabs}
        tab={tab}
        onTab={setTab}
      />
      {tab === 'content' && <LearnerContent course={shown} />}
      {tab === 'marks' && <MyMarks courseId={id} />}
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

function LearnerContent({ course }: { course: LearnCourse }) {
  const say = useSay();
  const { id } = course;
  const resume = resumeAt(course);
  return (
    <div className={columns}>
      <CourseIndex
        sections={course.sections.map((s) => ({
          ...s,
          items: s.items.filter((i) => i.type !== 'LABEL'),
        }))}
      />
      <div className="grid content-start gap-4">
        {course.summary && (
          <div className="text-lg">
            <RichText text={course.summary} />
          </div>
        )}
        {course.on_hold && (
          <div className="bg-warn-soft text-warn grid justify-items-start gap-1 rounded-2xl p-5">
            <p>{say(t.onHold)}</p>
            <Link
              to="/catalogo/compras"
              className="inline-flex min-h-11 items-center font-semibold"
            >
              {t.pay}
            </Link>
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
        {resume && (
          <Button
            className="max-w-full justify-self-start py-2 text-left break-words"
            onClick={() => navigate(`/cursos/${id}/${resume.id}`)}
          >
            {started(course) ? t.resume(resume.title) : t.start}
          </Button>
        )}
        {!course.on_trial && <MyAttendance courseId={id} />}
        {course.sections.map((section) => {
          const { done, total } = countOf(section);
          return (
            <SectionBox
              key={section.id}
              title={section.title}
              count={total > 0 ? t.counted(done, total) : null}
            >
              <ul className="divide-line divide-y">
                {section.items.map((item) =>
                  item.type === 'LABEL' ? (
                    item.text !== null && (
                      <li key={item.id} id={`elemento-${item.id}`} className="grid gap-2 py-4">
                        {item.new && (
                          <span className="bg-accent text-on-accent justify-self-start rounded-full px-2 text-[13px] font-bold">
                            {t.isNew}
                          </span>
                        )}
                        <RichText text={item.text} />
                      </li>
                    )
                  ) : (
                    <li key={item.id} aria-current={item.id === resume?.id ? 'step' : undefined}>
                      <ItemLine
                        id={item.id}
                        type={item.type}
                        title={item.title}
                        to={item.lock ? null : `/cursos/${id}/${item.id}`}
                        done={item.done}
                        locked={item.lock !== null}
                        isNew={item.new ?? false}
                        notes={
                          item.lock ? (
                            t.locked(item.lock)
                          ) : (
                            <>
                              {texts.types[item.type][0]}
                              {!item.required && ` · ${texts.editor.optional.toLowerCase()}`}
                              {item.done && <span className="sr-only">, {t.done}</span>}
                            </>
                          )
                        }
                      />
                    </li>
                  ),
                )}
              </ul>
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
    <section className="grid gap-6">
      {back}
      {place && <StepsBar place={place} />}
      <h1 className="text-4xl font-bold break-words">{item.title}</h1>
      {item.type === 'QUIZ' ? (
        <Quiz courseId={courseId} itemId={itemId} />
      ) : item.type === 'TASK' ? (
        <Task courseId={courseId} itemId={itemId} />
      ) : isShared(item.type) ? (
        <SharedView type={item.type} title={item.title} courseId={courseId} itemId={itemId} />
      ) : item.content.practice ? (
        <PracticeItem practice={item.content.practice} done={finished} />
      ) : item.type === 'CERTIFICATE' ? (
        <MyCertificate courseId={courseId} />
      ) : item.content.activity ? (
        <Activity courseId={courseId} itemId={itemId} initial={item.content.activity} />
      ) : (
        <Content item={item} page={page} setPage={setPage} />
      )}
      {item.completion === 'MANUAL' && finished && (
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
    </section>
  );
}
