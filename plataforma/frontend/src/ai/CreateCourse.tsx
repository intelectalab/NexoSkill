import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { type ApiError, asApiError } from '../http';
import { navigate } from '../router';
import { levelOfStudents } from '../theme/level';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { ai, type Credits } from './api';
import { aiCourses, type CourseBrief, type CourseDraft, type Length } from './coursesApi';
import { audiencesOf, courseTexts as t } from './courseTexts';
import { type Problem, problemOf, Short } from './Short';
import { texts } from './texts';

const COUNTS = [2, 3, 4, 5, 6, 8];
const QUESTIONS = [0, 3, 5, 8];
const MOST = 10;
const MATERIAL = 12000;
const EVERY = 2500;

/** Uno por tema: su lección y sus preguntas. */
const each = (credits: Credits, brief: Pick<CourseBrief, 'length' | 'questions'>) =>
  credits.tariff[brief.length] + brief.questions * credits.tariff.QUESTION;

/** Lo que hace un botón que pide algo a la IA: espera, y separa «no alcanza» de los demás problemas. */
function useOrder(onDone: (draft: CourseDraft) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [short, setShort] = useState<Problem | null>(null);
  const send = async (order: () => Promise<CourseDraft>) => {
    setBusy(true);
    setError(null);
    setShort(null);
    try {
      onDone(await order());
    } catch (e) {
      const problem = asApiError(e);
      const lack = problemOf(problem);
      if (lack) setShort(lack);
      else setError(problem);
    }
    setBusy(false);
  };
  return { busy, error, short, send, clear: () => [setError(null), setShort(null)] };
}

/** Crear un curso con IA. Lo que está a medias vive en el servidor: cerrar la ventana no lo pierde. */
export function CreateCourse({ onClose }: { onClose: () => void }) {
  const [turn, setTurn] = useState(0);
  const [credits, error] = useLoad(ai.credits, String(turn));
  const [mine, draftError, setMine] = useLoad(
    (signal) => aiCourses.mine(signal).then((draft) => ({ draft })),
    'mio',
  );
  /** Volvió a los datos del curso, con los temas ya propuestos. */
  const [again, setAgain] = useState(false);
  const [made, setMade] = useState<{ id: string; topics: number } | null>(null);
  const draft = mine?.draft ?? null;
  const moved = (next: CourseDraft | null) => {
    setMine({ draft: next });
    setAgain(false);
    setTurn((n) => n + 1);
  };

  const waits = draft?.stage === 'OUTLINING' || draft?.topics.some((x) => x.state === 'WRITING');
  useEffect(() => {
    if (!waits) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const look = () =>
      aiCourses.mine(controller.signal).then(
        (next) => {
          if (controller.signal.aborted) return;
          moved(next);
          timer = setTimeout(() => void look(), EVERY);
        },
        () => {
          // Un corte de internet no pierde nada: se vuelve a mirar
          if (!controller.signal.aborted) timer = setTimeout(() => void look(), EVERY * 2);
        },
      );
    timer = setTimeout(() => void look(), EVERY);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waits]);

  if (made) {
    const go = (open: boolean | string) => navigate(`/cursos/${made.id}`, { open });
    return (
      <Dialog title={t.done} onClose={() => go(false)}>
        <div className="grid gap-5">
          <p>{t.doneAbout(made.topics)}</p>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => go('ai-review')}>{t.reviewNow}</Button>
            <Button look="plain" onClick={() => go(false)}>
              {t.later}
            </Button>
          </div>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog title={t.title} size="wide" onClose={onClose}>
      <Loaded value={mine && credits} error={error ?? draftError}>
        {() => {
          if (!credits?.open) return <p>{texts.closed}</p>;
          if (draft?.stage === 'OUTLINING') return <Thinking onClose={onClose} />;
          if (draft?.stage === 'WRITING')
            return (
              <Writing
                draft={draft}
                onMoved={moved}
                onMade={(id, topics) => setMade({ id, topics })}
                onClose={onClose}
              />
            );
          if (draft?.stage === 'TOPICS' && !again)
            return (
              <Topics
                key={draft.id}
                draft={draft}
                credits={credits}
                onBack={() => setAgain(true)}
                onMoved={moved}
                onMade={(id, topics) => setMade({ id, topics })}
              />
            );
          return <Brief credits={credits} draft={draft} onMoved={moved} />;
        }}
      </Loaded>
    </Dialog>
  );
}

function Thinking({ onClose }: { onClose: () => void }) {
  return (
    <div className="grid gap-4">
      <div role="status" className="bg-soft grid gap-3 rounded-xl p-5">
        <span
          aria-hidden="true"
          className="border-line border-t-brand size-8 animate-spin rounded-full border-4 motion-reduce:animate-none"
        />
        <p className="text-lg font-semibold">{t.thinking}</p>
      </div>
      <Button look="plain" className="justify-self-start" onClick={onClose}>
        {t.close}
      </Button>
    </div>
  );
}

function Brief({
  credits,
  draft,
  onMoved,
}: {
  credits: Credits;
  draft: CourseDraft | null;
  onMoved: (next: CourseDraft) => void;
}) {
  const level = levelOfStudents();
  const kids = level === 'KINDER';
  const audiences = audiencesOf(level);
  const [brief, setBrief] = useState<CourseBrief>(() =>
    draft && !draft.example
      ? { title: draft.title, ...draft.brief }
      : {
          title: '',
          audience: audiences[0] ?? '',
          level: 1,
          count: 4,
          length: 'MEDIUM',
          questions: kids ? 0 : 5,
          material: '',
        },
  );
  const [key, setKey] = useState(() => crypto.randomUUID());
  const order = useOrder(onMoved);
  const set = (changes: Partial<CourseBrief>) => {
    setKey(crypto.randomUUID());
    order.clear();
    setBrief({ ...brief, ...changes });
  };
  const fields = order.error?.fields ?? {};
  const cost = credits.tariff.OUTLINE;
  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void order.send(() => aiCourses.start(key, brief));
      }}
    >
      {draft?.stage === 'FAILED' && draft.problem && <Notice>{draft.problem}</Notice>}
      {order.error && Object.keys(fields).length === 0 && <Notice>{order.error.message}</Notice>}
      <Field
        label={t.about}
        value={brief.title}
        maxLength={140}
        placeholder={kids ? t.exampleKids : t.example}
        error={fields.title}
        onChange={(e) => set({ title: e.target.value })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label={t.audience}
          value={brief.audience}
          error={fields.audience}
          options={Object.fromEntries(audiences.map((x) => [x, x]))}
          onChange={(e) => set({ audience: e.target.value })}
        />
        {!kids && (
          <Select
            label={t.level}
            value={String(brief.level)}
            error={fields.level}
            options={t.levels}
            onChange={(e) => set({ level: Number(e.target.value) })}
          />
        )}
        <Select
          label={t.count}
          value={String(brief.count)}
          error={fields.count}
          options={Object.fromEntries(COUNTS.map((n) => [n, String(n)]))}
          onChange={(e) => set({ count: Number(e.target.value) })}
        />
        <Select
          label={kids ? t.lengthKids : t.length}
          value={brief.length}
          error={fields.length}
          options={t.lengths}
          onChange={(e) => set({ length: e.target.value as Length })}
        />
        {!kids && (
          <Select
            label={t.questions}
            value={String(brief.questions)}
            error={fields.questions}
            options={Object.fromEntries(
              QUESTIONS.map((n) => [n, n === 0 ? t.noQuestions : String(n)]),
            )}
            onChange={(e) => set({ questions: Number(e.target.value) })}
          />
        )}
      </div>
      <TextArea
        label={t.material}
        hint={t.materialHint}
        value={brief.material}
        rows={3}
        maxLength={MATERIAL}
        error={fields.material}
        onChange={(e) => set({ material: e.target.value })}
      />
      <p className="text-muted -mt-3">{texts.write.privacy}</p>
      {order.short ? (
        <Short problem={order.short} onClose={order.clear} />
      ) : (
        <>
          <p
            className={`rounded-xl px-4 py-3 ${credits.balance < cost ? 'bg-warn-soft' : 'bg-soft'}`}
          >
            {texts.cost(cost, credits.balance)} {t.whole(cost + brief.count * each(credits, brief))}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={order.busy}>
              {t.propose}
            </Button>
            <Button
              look="plain"
              disabled={order.busy}
              onClick={() => void order.send(aiCourses.example)}
            >
              {t.seeExample}
            </Button>
          </div>
        </>
      )}
    </form>
  );
}

function Topics({
  draft,
  credits,
  onBack,
  onMoved,
  onMade,
}: {
  draft: CourseDraft;
  credits: Credits;
  onBack: () => void;
  onMoved: (next: CourseDraft) => void;
  onMade: (id: string, topics: number) => void;
}) {
  const kids = levelOfStudents() === 'KINDER';
  const [title, setTitle] = useState(draft.title);
  const [topics, setTopics] = useState(() =>
    draft.topics.map(({ title, aim }, i) => ({
      key: i,
      title,
      aim,
      from: (i + 1) as number | null,
    })),
  );
  const next = useRef(topics.length);
  const [fresh, setFresh] = useState<number | null>(null);
  const order = useOrder(onMoved);
  const change = (key: number, changes: Partial<{ title: string; aim: string }>) =>
    setTopics(topics.map((x) => (x.key === key ? { ...x, ...changes } : x)));
  const cost = topics.length * each(credits, draft.brief);
  const fields = order.error?.fields ?? {};
  const go = () =>
    order.send(async () => {
      const written = await aiCourses.write(
        title,
        topics.map(({ title, aim, from }) => ({ title, aim, from })),
      );
      // El ejemplo ya venía escrito
      if (draft.example) onMade(await aiCourses.finish(), topics.length);
      return written;
    });
  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void go();
      }}
    >
      <p>{draft.example ? t.fixExample : t.fix}</p>
      {order.error && Object.keys(fields).length === 0 && <Notice>{order.error.message}</Notice>}
      {fields.topics && <Notice>{fields.topics}</Notice>}
      <Field
        label={t.name}
        value={title}
        maxLength={140}
        error={fields.title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <ol className="grid gap-3">
        {topics.map((topic, i) => (
          <li
            key={topic.key}
            className="border-line flex flex-wrap items-start justify-between gap-2 rounded-xl border p-3 sm:flex-nowrap"
          >
            <span aria-hidden="true" className="w-6 shrink-0 pt-2.5 text-center font-bold">
              {i + 1}
            </span>
            <div className="grid min-w-0 flex-1 gap-3 max-sm:order-last max-sm:basis-full">
              <Field
                label={t.topicTitle(i + 1)}
                value={topic.title}
                maxLength={140}
                autoFocus={fresh === topic.key}
                error={fields[`topics.${String(i)}.title`]}
                onChange={(e) => change(topic.key, { title: e.target.value })}
              />
              <Field
                label={t.topicAim(i + 1)}
                value={topic.aim}
                maxLength={200}
                error={fields[`topics.${String(i)}.aim`]}
                onChange={(e) => change(topic.key, { aim: e.target.value })}
              />
            </div>
            <button
              type="button"
              aria-label={t.remove(i + 1)}
              title={t.remove(i + 1)}
              disabled={topics.length === 1}
              onClick={() => setTopics(topics.filter((x) => x.key !== topic.key))}
              className="text-muted hover:bg-soft hover:text-ink grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-30"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </li>
        ))}
      </ol>
      {!draft.example && topics.length < MOST && (
        <Button
          look="plain"
          className="justify-self-start"
          onClick={() => {
            const key = next.current++;
            setFresh(key);
            setTopics([...topics, { key, title: '', aim: '', from: null }]);
          }}
        >
          {t.add}
        </Button>
      )}
      {order.short ? (
        <Short problem={order.short} onClose={order.clear} />
      ) : (
        <>
          <p
            className={`rounded-xl px-4 py-3 ${!draft.example && credits.balance < cost ? 'bg-warn-soft' : 'bg-soft'}`}
          >
            {draft.example ? (
              <>
                <strong>{t.isExample}</strong> {t.free}
              </>
            ) : (
              `${t.sum(topics.length, draft.brief.questions, kids)} ${texts.cost(cost, credits.balance)}`
            )}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={order.busy}>
              {t.create}
            </Button>
            <Button look="plain" disabled={order.busy} onClick={onBack}>
              {t.back}
            </Button>
          </div>
        </>
      )}
    </form>
  );
}

function Writing({
  draft,
  onMoved,
  onMade,
  onClose,
}: {
  draft: CourseDraft;
  onMoved: (next: CourseDraft) => void;
  onMade: (id: string, topics: number) => void;
  onClose: () => void;
}) {
  const order = useOrder(onMoved);
  const [error, setError] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const { topics } = draft;
  const done = topics.filter((x) => x.state === 'DONE').length;
  const busy = topics.some((x) => x.state === 'WRITING');
  const finish = async () => {
    setMaking(true);
    setError(null);
    try {
      onMade(await aiCourses.finish(), done);
    } catch (e) {
      setError(asApiError(e).message);
      setMaking(false);
    }
  };
  // Si salieron todos, no hay nada que preguntar
  const asked = useRef(false);
  const whole = done === topics.length;
  useEffect(() => {
    if (!whole || asked.current) return;
    asked.current = true;
    void finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [whole]);
  const why = topics.find((x) => x.state === 'FAILED')?.problem;
  return (
    <div className="grid gap-5">
      <ol className="divide-line divide-y">
        {topics.map((topic, i) => (
          <li key={i} className="flex gap-3 py-3">
            <span aria-hidden="true" className="w-6 shrink-0 text-center font-bold">
              {topic.state === 'DONE' ? '✓' : i + 1}
            </span>
            <span className="grid min-w-0">
              <strong className="break-words">{topic.title}</strong>
              <span className={topic.state === 'FAILED' ? 'text-bad' : 'text-muted'}>
                {t.state(topic)}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <div
        role="progressbar"
        aria-label={t.progress}
        aria-valuenow={done}
        aria-valuemin={0}
        aria-valuemax={topics.length}
        className="bg-soft h-2.5 rounded-full"
      >
        <span
          className="bg-brand block h-full rounded-full"
          style={{ width: `${String((done / topics.length) * 100)}%` }}
        />
      </div>
      {error && <Notice>{error}</Notice>}
      {order.error && <Notice>{order.error.message}</Notice>}
      {busy ? (
        <>
          <p role="status">{t.canClose}</p>
          <Button look="plain" className="justify-self-start" onClick={onClose}>
            {t.close}
          </Button>
        </>
      ) : order.short ? (
        <Short problem={order.short} onClose={order.clear} />
      ) : (
        (!whole || error) && (
          <>
            {!whole && (
              <p role="alert" className="bg-warn-soft rounded-xl px-4 py-3">
                <strong>{t.missing}</strong> {why}
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              {done > 0 && (
                <Button disabled={making || order.busy} onClick={() => void finish()}>
                  {t.finish(done)}
                </Button>
              )}
              {!whole && (
                <Button
                  look={done > 0 ? 'plain' : 'main'}
                  disabled={making || order.busy}
                  onClick={() => void order.send(aiCourses.retry)}
                >
                  {t.retry}
                </Button>
              )}
            </div>
          </>
        )
      )}
    </div>
  );
}
