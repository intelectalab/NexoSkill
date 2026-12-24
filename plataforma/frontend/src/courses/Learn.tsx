import { ArrowLeft, Check, ChevronRight, Download, ExternalLink, Lock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { MyAttendance } from '../agenda/Attendance';
import { Quiz } from '../grades/Quiz';
import { Task } from '../grades/Task';
import { isShared } from '../participation/api';
import { SharedView } from '../participation/SharedView';
import { Activity } from '../questions/Activity';
import { SceneView } from '../questions/board/SceneView';
import { onSent } from '../http';
import { hrefOf, navigate } from '../router';
import { useSay } from '../template';
import { useCourseLevel } from '../theme/level';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { learn, type LearnCourse, type OpenItem } from './api';
import { CourseRow } from './CourseRow';
import { icons } from './icons';
import { PathsLink } from './MyPaths';
import { countOf, placeOf, resumeAt, started } from './steps';
import { StepNav, StepsBar } from './StepNav';
import { size, texts } from './texts';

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

export function CourseView({ id }: { id: string }) {
  const say = useSay();
  const [shown, error] = useLoad((signal) => learn.course(id, signal), id);
  useCourseLevel(id, shown?.level);

  if (shown === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;

  const resume = resumeAt(shown);

  return (
    <section className="grid gap-8">
      <a
        href={hrefOf('/cursos')}
        onClick={go('/cursos')}
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {say(t.backAll)}
      </a>
      <header className="grid gap-3">
        <h1 className="text-4xl font-bold break-words">{shown.title}</h1>
        {shown.summary && <p className="text-muted text-lg">{shown.summary}</p>}
        <div className="max-w-md">
          <Progress value={shown.progress} />
        </div>
        {shown.on_hold && (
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
        {shown.on_trial && (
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
            {started(shown) ? t.resume(resume.title) : t.start}
          </Button>
        )}
      </header>
      {!shown.on_trial && <MyAttendance courseId={id} />}
      {shown.sections.map((section) => (
        <section
          key={section.id}
          className="border-line grid gap-x-10 gap-y-3 border-t pt-5 lg:grid-cols-[14rem_1fr]"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 lg:grid lg:content-start">
            <h2 className="text-2xl font-bold break-words">{section.title}</h2>
            <SectionCount section={section} />
          </div>
          <ul className="divide-line min-w-0 divide-y">
            {section.items.map((item) => {
              if (item.type === 'LABEL') {
                return item.text === null ? null : (
                  <li key={item.id} className="px-3 py-4">
                    <RichText text={item.text} />
                  </li>
                );
              }
              const Icon = item.lock ? Lock : icons[item.type];
              const body = (
                <>
                  <Icon
                    aria-hidden="true"
                    className={`size-6 shrink-0 ${item.lock ? 'text-lock' : 'text-brand-ink'}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold break-words">{item.title}</span>
                    <span className={`block text-[15px] ${item.lock ? 'text-lock' : 'text-muted'}`}>
                      {item.lock ? t.locked(item.lock) : texts.types[item.type][0]}
                    </span>
                  </span>
                  {item.done ? (
                    <span className="text-ok flex shrink-0 items-center gap-1 font-semibold">
                      <Check aria-hidden="true" className="size-5" />
                      {t.done}
                    </span>
                  ) : (
                    !item.lock && (
                      <ChevronRight aria-hidden="true" className="text-muted size-5 shrink-0" />
                    )
                  )}
                </>
              );
              const here = item.id === resume?.id;
              return (
                <li key={item.id} aria-current={here ? 'step' : undefined}>
                  {item.lock ? (
                    <div className="flex min-h-16 items-center gap-4 px-3 py-3">{body}</div>
                  ) : (
                    <a
                      href={hrefOf(`/cursos/${id}/${item.id}`)}
                      onClick={go(`/cursos/${id}/${item.id}`)}
                      className={`hover:bg-soft flex min-h-16 items-center gap-4 px-3 py-3 no-underline ${here ? 'bg-surface border-brand-ink border-l-6' : ''}`}
                    >
                      {body}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </section>
  );
}

function SectionCount({ section }: { section: Parameters<typeof countOf>[0] }) {
  const { done, total } = countOf(section);
  if (total === 0) return null;
  return done === total ? (
    <span className="text-ok flex items-center gap-1 font-semibold">
      <Check aria-hidden="true" className="size-5" />
      {t.done}
    </span>
  ) : (
    <span className="text-muted tabular-nums">{t.counted(done, total)}</span>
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

function Content({
  item,
  page,
  setPage,
}: {
  item: OpenItem;
  page: number;
  setPage: (n: number) => void;
}) {
  const { content } = item;
  const card = 'border-line bg-surface rounded-2xl border p-5 sm:p-8';

  switch (item.type) {
    case 'ACTIVITY':
    case 'QUIZ':
    case 'TASK':
    case 'FORUM':
    case 'WALL':
    case 'CHOICE':
    case 'SURVEY':
    case 'GLOSSARY':
    case 'VIDEO':
    case 'LIVE':
      return null;
    case 'TEXT':
    case 'LABEL':
      return (
        <div className={card}>
          <RichText text={content.text ?? ''} />
        </div>
      );
    case 'LINK':
      return (
        <div className={`${card} grid justify-items-start gap-3`}>
          <p className="text-muted break-all">{content.url && new URL(content.url).hostname}</p>
          <a
            href={content.url}
            target="_blank"
            rel="noopener noreferrer"
            className="bg-brand text-on-brand flex min-h-12 items-center gap-2 rounded-full px-6 font-semibold no-underline"
          >
            {t.openLink} <ExternalLink aria-hidden="true" className="size-5" />
          </a>
          <p className="text-muted text-[15px]">{t.linkNote}</p>
        </div>
      );
    case 'AUDIO':
      return content.file?.url ? (
        <div className={`${card} grid gap-3`}>
          <audio controls preload="metadata" src={content.file.url} className="w-full" />
          <p className="text-muted">{content.file.name}</p>
        </div>
      ) : null;
    case 'DOCUMENT':
    case 'FOLDER': {
      const list = content.file ? [content.file] : (content.files ?? []);
      return (
        <ul className="divide-line border-line divide-y border-y">
          {list.map((file) => (
            <li key={file.id}>
              <a
                href={file.url}
                download={file.name}
                className="hover:bg-soft flex min-h-16 items-center gap-4 px-2 py-3 no-underline"
              >
                <Download aria-hidden="true" className="text-brand-ink size-6 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold break-all">{file.name}</span>
                  <span className="text-muted block text-[15px]">{size(file.size)}</span>
                </span>
                <span className="sr-only">{t.download}</span>
              </a>
            </li>
          ))}
        </ul>
      );
    }
    case 'BOOK': {
      const current = content.pages?.[page];
      return (
        <div className="grid gap-4">
          {current && (
            <article className={`${card} grid gap-4`}>
              <h2 className="text-2xl font-bold">{current.title}</h2>
              <RichText text={current.body} />
            </article>
          )}
          <Pages
            title={item.title}
            at={page}
            total={content.pages?.length ?? 0}
            go={setPage}
            previous={t.previous}
            next={t.next}
            pageOf={t.pageOf}
          />
        </div>
      );
    }
    case 'SLIDES': {
      const total = content.slides?.length ?? 0;
      const current = content.slides?.[page];
      return (
        <div className="grid gap-4">
          {current && (
            <article key={page} className={`${card} grid gap-4`}>
              <SceneView scene={current} />
              {current.text && <p className="text-lg whitespace-pre-wrap">{current.text}</p>}
            </article>
          )}
          {total > 1 && (
            <Pages
              title={item.title}
              at={page}
              total={total}
              go={setPage}
              previous={texts.slides.previous}
              next={texts.slides.next}
              pageOf={texts.slides.of}
            />
          )}
        </div>
      );
    }
  }
}

/** Pasar páginas o láminas. */
const Pages = ({
  title,
  at,
  total,
  go: open,
  previous,
  next,
  pageOf,
}: {
  title: string;
  at: number;
  total: number;
  go: (n: number) => void;
  previous: string;
  next: string;
  pageOf: (n: number, total: number) => string;
}) => (
  <nav className="flex flex-wrap items-center gap-3" aria-label={title}>
    <Button look="plain" disabled={at === 0} onClick={() => open(at - 1)}>
      {previous}
    </Button>
    <span role="status" className="tabular-nums">
      {pageOf(at + 1, total)}
    </span>
    <Button look="plain" disabled={at >= total - 1} onClick={() => open(at + 1)}>
      {next}
    </Button>
  </nav>
);
