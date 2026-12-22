import { PartyPopper } from 'lucide-react';
import { useState } from 'react';

import { scanned } from '../files';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { activity, type ActivityQuestion, type ActivityState } from './api';
import { QuestionRun } from './QuestionRun';
import type { Stage } from './stage';
import { texts } from './texts';

const t = texts.activity;

/** Las preguntas de una actividad del curso. */
export function Activity({
  courseId,
  itemId,
  initial,
}: {
  courseId: string;
  itemId: string;
  initial: ActivityState;
}) {
  const [state, setState] = useState(initial);

  const update = (
    id: string,
    { finished, percent }: { finished: boolean; percent: number | null },
    change: Partial<ActivityQuestion>,
  ) =>
    setState((s) => ({
      ...s,
      finished,
      percent,
      questions: s.questions.map((q) => (q.id === id ? { ...q, ...change } : q)),
    }));

  const stage = (id: string): Stage => ({
    record: async (audio) => {
      const file = await activity.record(courseId, itemId, id, audio);
      // Si sigue en revisión, el servidor lo dice al enviar
      await scanned(file);
      return file;
    },
    renewAudio: async () => {
      const fresh = await activity.open(courseId, itemId);
      return String(fresh.questions.find((q) => q.id === id)?.prompt.audio);
    },
    voice: '',
  });

  return (
    <QuestionRun
      questions={state.questions}
      finished={state.finished}
      stage={stage}
      onAnswer={async (id, key, response) => {
        const outcome = await activity.answer(courseId, itemId, id, key, response);
        update(id, outcome, { response, result: outcome.result });
        return outcome.result;
      }}
      onMove={async (id, turn, next) => {
        const played = await activity.move(courseId, itemId, id, turn, next);
        update(id, played, { board: played.board, result: played.result });
        return played;
      }}
    >
      {(go) => (
        <Done
          state={state}
          onAgain={async () => {
            setState(await activity.again(courseId, itemId));
            go(0);
          }}
          onReview={() => go(0)}
        />
      )}
    </QuestionRun>
  );
}

function Done({
  state,
  onAgain,
  onReview,
}: {
  state: ActivityState;
  onAgain: () => Promise<void>;
  onReview: () => void;
}) {
  const again = useSubmit(onAgain);
  return (
    <>
      <PartyPopper aria-hidden="true" className="text-brand-ink size-10" />
      <h2 className="text-3xl font-bold">{t.done}</h2>
      {state.percent === null ? (
        <p className="text-lg">{t.pending}</p>
      ) : (
        <p className="text-ok text-4xl font-bold tabular-nums">{t.percent(state.percent)}</p>
      )}
      <p className="text-muted">{t.attempt(state.attempt)}</p>
      {again.message && <Notice>{again.message}</Notice>}
      <div className="flex flex-wrap gap-3">
        <Button onClick={again.run} disabled={again.busy}>
          {t.again}
        </Button>
        <Button look="plain" onClick={onReview}>
          {t.review}
        </Button>
      </div>
    </>
  );
}
