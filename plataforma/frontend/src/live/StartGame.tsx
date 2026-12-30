import { Radio } from 'lucide-react';
import { useState } from 'react';

import { navigate } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Cancel } from '../ui/Cancel';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { live, pathOf, type Sources } from './api';
import { texts } from './texts';

const t = texts.start;
const SECONDS = [10, 20, 30, 60, 90, 120];
const COUNTS = [5, 10, 15, 20, 30];

/** El docente abre una partida desde su curso. */
export function StartButton({ course }: { course: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look="plain" onClick={() => setOpen(true)}>
        <span className="inline-flex items-center gap-2">
          <Radio aria-hidden="true" className="size-5" />
          {texts.name}
        </span>
      </Button>
      {open && <Start course={course} onClose={() => setOpen(false)} />}
    </>
  );
}

function Start({ course, onClose }: { course: string; onClose: () => void }) {
  const say = useSay();
  const [sources, error] = useLoad((signal) => live.sources(course, signal), course);
  return (
    <Dialog title={texts.name} onClose={onClose}>
      <div className="grid gap-5">
        <p className="text-muted">{say(t.detail)}</p>
        <Loaded value={sources} error={error}>
          {(shown) => (
            <>
              {shown.open.length > 0 && (
                <section className="grid gap-2">
                  <h3 className="font-bold">{t.going}</h3>
                  <ul className="grid gap-2">
                    {shown.open.map((game) => (
                      <li key={game.id} className="flex items-center justify-between gap-3">
                        <span className="min-w-0 break-words">
                          {game.title}{' '}
                          <span className="text-muted tabular-nums">· {game.code}</span>
                        </span>
                        <Button onClick={() => navigate(pathOf(course, game.id))}>
                          {t.resume}
                          <span className="sr-only">: {game.title}</span>
                        </Button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {shown.quizzes.length + shown.topics.length === 0 ? (
                <p>{t.none}</p>
              ) : (
                <Form course={course} sources={shown} onClose={onClose} />
              )}
            </>
          )}
        </Loaded>
      </div>
    </Dialog>
  );
}

function Form({
  course,
  sources: { quizzes, topics },
  onClose,
}: {
  course: string;
  sources: Sources;
  onClose: () => void;
}) {
  const say = useSay();
  const [from, setFrom] = useState('');
  const [count, setCount] = useState(10);
  const [seconds, setSeconds] = useState(20);
  const [kind, id = ''] = from.split(':');
  const quiz = kind === 'quiz' ? quizzes.find((q) => q.id === id) : undefined;
  const form = useSubmit(async () => {
    const { id: game } = await live.start(course, {
      ...(kind === 'quiz' ? { quiz: id } : { topic: id }),
      count,
      seconds,
    });
    navigate(pathOf(course, game));
  });
  return (
    <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
      {form.message && <Notice>{form.message}</Notice>}
      <Select
        label={t.from}
        value={from}
        hint={
          quiz && quiz.questions < quiz.all
            ? `${t.some(quiz.questions, quiz.all)} ${t.kinds}`
            : t.kinds
        }
        error={form.fields.quiz ?? form.fields.topic}
        onChange={(e) => setFrom(e.target.value)}
        options={{
          '': t.choose,
          ...(quizzes.length > 0 && {
            [t.quizzes]: Object.fromEntries(
              quizzes.map((q) => [`quiz:${q.id}`, t.option(q.title, q.questions)]),
            ),
          }),
          ...(topics.length > 0 && {
            [t.topics]: Object.fromEntries(
              topics.map((topic) => [`topic:${topic.id}`, t.option(topic.path, topic.questions)]),
            ),
          }),
        }}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        {/* Un cuestionario va entero, en su orden */}
        {kind !== 'quiz' && (
          <Select
            label={t.count}
            value={count}
            error={form.fields.count}
            onChange={(e) => setCount(Number(e.target.value))}
            options={Object.fromEntries(COUNTS.map((n) => [String(n), String(n)]))}
          />
        )}
        <Select
          label={t.seconds}
          value={seconds}
          error={form.fields.seconds}
          onChange={(e) => setSeconds(Number(e.target.value))}
          options={Object.fromEntries(SECONDS.map((n) => [String(n), t.each(n)]))}
        />
      </div>
      {quiz && <p className="bg-warn-soft text-warn rounded-xl px-4 py-3">{say(t.shows)}</p>}
      <div className="flex flex-wrap items-start gap-3">
        <Button type="submit" disabled={form.busy || from === ''} reason={from === '' && t.pick}>
          {t.open}
        </Button>
        <Cancel onClose={onClose}>{t.cancel}</Cancel>
      </div>
    </form>
  );
}
