import { type ReactNode, useContext, useState } from 'react';

import type { LearnerTask, QuizCover } from '../../grades/api';
import { modeOf, questionsIn } from '../../grades/exam';
import { Cover } from '../../grades/Quiz';
import { Task } from '../../grades/Task';
import { asApiError } from '../../http';
import { GameItem } from '../../live/GameItem';
import type { AskedQuestion, SharedSettings, VideoState } from '../../participation/api';
import { Choice } from '../../participation/Choice';
import { Forum } from '../../participation/Forum';
import { Glossary } from '../../participation/Glossary';
import { LiveClass } from '../../participation/LiveClass';
import { useSource } from '../../participation/useSource';
import { Answer } from '../../participation/Survey';
import { Video } from '../../participation/Video';
import { Wall } from '../../participation/Wall';
import { type Board, type Prompt, type QuestionInput, questions } from '../../questions/api';
import { toScene } from '../../questions/board/lookOnly';
import { newSeed, Preview } from '../../questions/Preview';
import { FaceContext, faceOf } from '../../questions/presentation';
import type { Picked } from '../../questions/QuestionPicker';
import { useDrawn } from '../../questions/styles';
import { PackageLook } from '../../scorm/PackageLook';
import { Cover as ToolCover } from '../../tools/ToolItem';
import { useSay } from '../../template';
import { levelOfStudents } from '../../theme/level';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Notice } from '../../ui/Notice';
import { Phone } from '../../ui/Phone';
import { RichText, WithFormulas } from '../../ui/RichText';
import { useLoad } from '../../ui/useLoad';
import { courses, type ItemType } from '../api';
import { Content } from '../Content';
import { PracticeItem } from '../PracticeItem';
import { texts } from '../texts';
import type { Values } from './values';

const t = texts.item.view;

/** Lo escrito hasta ahora, como lo verá quien lo abre. No guarda ni envía nada. */
export function StudentView({
  courseId,
  type,
  values,
  onClose,
}: {
  courseId: string;
  type: ItemType;
  values: Values;
  onClose: () => void;
}) {
  const say = useSay();
  const [on, setOn] = useState<keyof typeof t.screens>('COMPUTER');
  const page = (
    <div data-level={levelOfStudents()} className="grid gap-6">
      {type !== 'LABEL' && (
        <h1 className="text-3xl font-bold break-words">{values.title || texts.types[type][0]}</h1>
      )}
      <Shown courseId={courseId} type={type} values={values} />
    </div>
  );
  return (
    <Dialog title={say(t.title)} size="full" onClose={onClose}>
      <div className="grid gap-5">
        <div className="flex flex-wrap items-center gap-2">
          {(Object.keys(t.screens) as (keyof typeof t.screens)[]).map((key) => (
            <Button
              key={key}
              look={on === key ? 'main' : 'plain'}
              aria-pressed={on === key}
              onClick={() => setOn(key)}
            >
              {t.screens[key]}
            </Button>
          ))}
        </div>
        <p className="text-muted">{t.note}</p>
        {on === 'PHONE' ? (
          <Phone title={t.phone}>{page}</Phone>
        ) : (
          <div className="border-line bg-page rounded-2xl border p-5">{page}</div>
        )}
      </div>
    </Dialog>
  );
}

const Still = ({ children }: { children: ReactNode }) => <div inert>{children}</div>;
const Missing = ({ children }: { children: ReactNode }) => <p className="text-muted">{children}</p>;

const people = { staff: false, more: false, open: true };

function Shown({
  courseId,
  type,
  values: v,
}: {
  courseId: string;
  type: ItemType;
  values: Values;
}) {
  const at = { courseId, itemId: 'vista' };
  switch (type) {
    case 'FORUM': {
      const { text, attach, mode = 'OPEN', first, complete } = v.shared as SharedSettings['FORUM'];
      return (
        <Still>
          <Forum
            {...at}
            sample={{
              ...people,
              text,
              attach,
              mode,
              must_post: first ?? false,
              complete: complete ?? 'POST',
              topics: [],
            }}
          />
        </Still>
      );
    }
    case 'WALL': {
      const wall = v.shared as SharedSettings['WALL'];
      return (
        <Still>
          <Wall
            {...at}
            sample={{
              ...people,
              text: wall.text,
              review: wall.review,
              accepts: wall.accepts ?? 'ALL',
              likes: wall.social ?? true,
              comments: wall.social ?? true,
              columns: (wall.columns ?? []).map((c, i) => ({ id: String(i), label: c.label })),
              posts: [],
            }}
          />
        </Still>
      );
    }
    case 'GLOSSARY': {
      const glossary = v.shared as SharedSettings['GLOSSARY'];
      return (
        <Still>
          <Glossary
            {...at}
            sample={{
              text: glossary.text,
              review: glossary.review,
              staff: false,
              can_add: glossary.learners_add,
              categories: glossary.categories ?? [],
              entries: (glossary.words ?? [])
                .filter((w) => w.term.trim() !== '')
                .map((w, i) => ({
                  ...w,
                  id: String(i),
                  author: null,
                  pending: false,
                  can_delete: false,
                })),
            }}
          />
        </Still>
      );
    }
    case 'CHOICE': {
      const choice = v.shared as SharedSettings['CHOICE'];
      return (
        <Still>
          <Choice
            {...at}
            sample={{
              text: choice.text,
              results: choice.results,
              change: choice.change ?? true,
              staff: false,
              open: true,
              mine: null,
              options: choice.options.map((o, i) => ({
                id: String(i),
                label: o.label,
                capacity: o.capacity === '' ? null : o.capacity,
                full: false,
                votes: null,
              })),
            }}
          />
        </Still>
      );
    }
    case 'GAME': {
      const game = v.shared as SharedSettings['GAME'];
      const chosen = (game.questions ?? []).length;
      return (
        <Still>
          <GameItem
            {...at}
            sample={{
              staff: false,
              text: game.text,
              mode: game.mode ?? 'CLASS',
              seconds: game.seconds ?? 20,
              total: chosen,
              closes_at: v.rule.closes_at,
              closed: false,
              done: false,
              games: [],
            }}
          />
        </Still>
      );
    }
    case 'LIVE': {
      const live = v.shared as SharedSettings['LIVE'];
      if (live.starts_at === null) return <Missing>{t.noDate}</Missing>;
      return (
        <Still>
          <LiveClass
            {...at}
            sample={{
              text: live.text,
              staff: false,
              starts_at: live.starts_at,
              minutes: Number(live.minutes) || 60,
              provider: 'OTHER',
              cancelled: live.cancelled,
              state: 'SOON',
              opens_in: 3600,
              recording: false,
            }}
          />
        </Still>
      );
    }
    case 'VIDEO':
      return <VideoPreview {...at} title={v.title} video={v.shared as SharedSettings['VIDEO']} />;
    case 'SURVEY':
      return <SurveyView survey={v.shared as SharedSettings['SURVEY']} />;
    case 'QUIZ': {
      const cover: QuizCover = {
        questions: questionsIn(v.quiz),
        minutes: Number(v.quiz.minutes) || null,
        policy: v.quiz.policy,
        attempts_max: Number(v.quiz.attempts) || 1,
        attempts_left: Number(v.quiz.attempts) || 1,
        answers: v.quiz.answers,
        closes_at: v.rule.closes_at,
        closed: false,
        open: null,
        percent: null,
        attempts: [],
        message: null,
        needs_code: v.quiz.has_code,
        outside: false,
        next_at: null,
        rules: {
          behaviour: v.quiz.behaviour,
          per_page: Number(v.quiz.per_page),
          sequential: v.quiz.sequential,
          expired: Number(v.quiz.minutes) ? v.quiz.expired : 'SUBMIT',
          grace: Number(v.quiz.grace) || null,
          wrong_penalty: Number(v.quiz.wrong_penalty),
          partial: v.quiz.partial,
          max_exits: Number(v.quiz.max_exits) || null,
          extra: false,
          question_seconds:
            modeOf(v.quiz) === 'FORWARD' ? Number(v.quiz.question_seconds) || null : null,
        },
      };
      const nothing = () => Promise.resolve();
      return (
        <div className="grid gap-5">
          <Still>
            <Cover cover={cover} shown={null} onStart={nothing} onSee={nothing} />
          </Still>
          {v.quiz.picks.length > 0 && (
            <p className="text-muted">{t.random(questionsIn(v.quiz) - v.quiz.questions.length)}</p>
          )}
          {(v.quiz.questions.length > 0 || v.quiz.picks.length === 0) && (
            <FaceContext value={faceOf(v.quiz)}>
              <Questions list={v.quiz.questions} />
            </FaceContext>
          )}
        </div>
      );
    }
    case 'TASK': {
      const sample: LearnerTask = {
        ...v.task,
        can_submit: true,
        is_late: false,
        extended: false,
        team: null,
        work: null,
      };
      return (
        <Still>
          <Task {...at} sample={sample} />
        </Still>
      );
    }
    case 'ACTIVITY':
      return (
        <FaceContext value={faceOf(v.face)}>
          <Questions list={v.chosen} />
        </FaceContext>
      );
    case 'PRACTICE':
      return (
        <div className="grid gap-5">
          {v.text && <RichText text={v.text} />}
          <PracticeView courseId={courseId} values={v} />
        </div>
      );
    case 'SCORM':
      return (
        <PackageLook courseId={courseId} value={v.scorm} title={v.title || texts.types.SCORM[0]} />
      );
    case 'EXTERNAL':
      return (
        <div inert>
          <ToolCover
            cover={{
              text: v.external.text,
              policy: v.external.policy,
              closed: false,
              tool: v.external.tool?.name ?? texts.types.EXTERNAL[0],
              open: true,
              names: v.external.tool?.names === true,
              state: 'NEW',
              percent: null,
            }}
            onOpen={() => Promise.resolve()}
            onRefresh={() => undefined}
          />
        </div>
      );
    case 'CERTIFICATE':
      return null;
    default:
      return <Material type={type} values={v} />;
  }
}

/** Se puede recorrer entera: las páginas, las condiciones y lo que falta por responder. */
export function SurveyView({ survey }: { survey: SharedSettings['SURVEY'] }) {
  const shown = survey.questions.filter((q) => !q.hidden) as AskedQuestion[];
  if (shown.every((q) => q.text.trim() === '')) return <Missing>{t.noQuestions}</Missing>;
  return (
    <Answer
      room={null}
      survey={{
        text: survey.text,
        anonymous: survey.anonymous,
        change: survey.change ?? false,
        questions: shown,
      }}
    />
  );
}

function PracticeView({ courseId, values: v }: { courseId: string; values: Values }) {
  const [found, error] = useLoad((signal) => courses.practiceTopics(courseId, signal), courseId);
  if (found === null) return error ? <Notice>{error}</Notice> : <p>{texts.loading}</p>;
  const topic = found.topics.find((x) => x.id === v.practice.topic);
  if (!topic || v.practice.level === null) return <Missing>{t.noTopic}</Missing>;
  return (
    <Still>
      <PracticeItem
        done={false}
        practice={{ topic_id: topic.id, topic: topic.title, level: v.practice.level }}
      />
    </Still>
  );
}

/** Cada pregunta se puede probar: la corrige el mismo motor y no queda registrada. */
function Questions({ list }: { list: Picked[] }) {
  const [trying, setTrying] = useState<{
    input: QuestionInput;
    prompt: Prompt;
    board: Board | undefined;
    seed: number;
  } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Con el estilo elegido desde que se abre: no hay que buscarlo ni volver a escogerlo
  const { style } = useContext(FaceContext);
  const { box } = useDrawn(style);
  if (list.length === 0) return <Missing>{t.noQuestions}</Missing>;
  const open = async (id: string) => {
    setProblem(null);
    try {
      const {
        kind,
        stem,
        hint,
        explanation,
        content,
        case: story = '',
        figures = [],
      } = await questions.get(id);
      const input: QuestionInput = {
        kind,
        stem,
        hint,
        explanation,
        content,
        case: story,
        figures,
        unexplained: true,
      };
      const seed = newSeed();
      const { prompt, board } = await questions.preview(input, seed);
      setTrying({ input, prompt, board, seed });
    } catch (e) {
      setProblem(asApiError(e).message);
    }
  };
  return (
    <div className="grid gap-3">
      {problem && <Notice>{problem}</Notice>}
      <ol
        {...box}
        className="text-ink grid gap-2 rounded-2xl data-[face=INTENSE]:p-4 data-paint:p-4"
      >
        {list.map((q, i) => (
          <li
            key={q.id}
            className="border-line bg-surface flex flex-wrap items-center gap-3 rounded-xl border p-3 pl-4"
          >
            <span className="min-w-0 flex-1 basis-48 break-words">
              {i + 1}. <WithFormulas text={q.stem} />
            </span>
            <Button look="plain" aria-label={t.tryOne(i + 1)} onClick={() => void open(q.id)}>
              {t.try}
            </Button>
          </li>
        ))}
      </ol>
      {trying && <Preview {...trying} onClose={() => setTrying(null)} />}
    </div>
  );
}

function Material({ type, values: v }: { type: ItemType; values: Values }) {
  const [page, setPage] = useState(0);
  const own = type === 'FOLDER' ? v.folder : v.file ? [v.file] : [];
  if (['DOCUMENT', 'AUDIO', 'FOLDER'].includes(type) && own.length === 0)
    return <Missing>{t.noFile}</Missing>;
  if (type === 'LINK' && !URL.canParse(v.url)) return <Missing>{t.noLink}</Missing>;
  const content = (
    <Content
      page={page}
      setPage={setPage}
      item={{
        id: 'vista',
        level: null,
        type,
        title: v.title,
        completion: v.rule.completion,
        done: false,
        content: {
          text: v.text,
          url: v.url,
          show: v.show,
          preview: v.preview ?? null,
          files: own.map((file) => ({ ...file, url: v.download ? '#' : null })),
          ...(type !== 'FOLDER' &&
            own[0] && { file: { ...own[0], url: v.download || type === 'AUDIO' ? '#' : null } }),
          pages: v.pages,
          slides: v.slides.map((s) => ({ ...toScene(s.scene), text: s.text || null })),
        },
      }}
    />
  );
  // En un libro y en las láminas se puede pasar de una a otra; un enlace o un archivo no se abre desde aquí
  return type === 'BOOK' || type === 'SLIDES' ? content : <Still>{content}</Still>;
}

function VideoPreview({
  courseId,
  itemId,
  title,
  video,
}: {
  courseId: string;
  itemId: string;
  title: string;
  video: SharedSettings['VIDEO'];
}) {
  const source = useSource(courseId, video);
  if (source === null) return <Missing>{t.noVideo}</Missing>;
  const sample: VideoState = {
    text: video.text,
    source,
    no_skip: video.no_skip,
    min: video.min ?? null,
    captions: video.captions ?? null,
    open: true,
    last: 0,
    max: 0,
    ended: false,
    pauses: [],
  };
  return (
    <div className="grid gap-3">
      {video.pauses.length > 0 && <Missing>{t.pauses(video.pauses.length)}</Missing>}
      <Still>
        <Video key={source.ref} courseId={courseId} itemId={itemId} title={title} sample={sample} />
      </Still>
    </div>
  );
}
