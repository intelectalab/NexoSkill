import { useState } from 'react';

import { scanned } from '../files';
import { Stars } from '../kids/parts';
import { useSay } from '../kids/say';
import { texts as kidsTexts } from '../kids/texts';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { PenScore } from '../ui/Pen';
import { useSubmit } from '../ui/useSubmit';
import { activity, type ActivityQuestion, type ActivityState } from './api';
import { faceOf } from './presentation';
import { QuestionRun } from './QuestionRun';
import type { Stage } from './stage';
import { texts } from './texts';

const t = texts.activity;

/** Las preguntas de una actividad del curso. */
export function Activity({
  courseId,
  itemId,
  initial,
  onBack,
}: {
  courseId: string;
  itemId: string;
  initial: ActivityState;
  /** En la pantalla de los niños, a los demás juegos. */
  onBack?: () => void;
}) {
  const [state, setState] = useState(initial);

  const update = (
    id: string,
    {
      finished,
      percent,
      stars = null,
    }: { finished: boolean; percent: number | null; stars?: number | null },
    change: Partial<ActivityQuestion>,
  ) =>
    setState((s) => ({
      ...s,
      finished,
      percent,
      stars,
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
    piece: (piece, to) => activity.piece(courseId, itemId, id, piece, to),
  });

  return (
    <QuestionRun
      questions={state.questions}
      face={faceOf(state)}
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
          onBack={onBack}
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

/** El final para un niño: sus estrellas. El porcentaje es para su docente. */
function Won({
  state,
  again,
  onBack,
}: {
  state: ActivityState;
  again: ReturnType<typeof useSubmit>;
  onBack: () => void;
}) {
  const stars = state.stars ?? 1;
  const words = state.percent === null ? kidsTexts.item.wait : (kidsTexts.item.done[stars] ?? '');
  useSay(words);
  return (
    <div className="grid w-full justify-items-center gap-6 text-center">
      <Stars got={stars} of={3} className="size-20 sm:size-28" />
      <h2 className="text-4xl font-bold">{words}</h2>
      {again.message && <Notice>{again.message}</Notice>}
      <div className="flex flex-wrap justify-center gap-4">
        <Button className="min-h-16 text-xl" onClick={onBack}>
          {kidsTexts.item.more}
        </Button>
        <Button look="plain" className="min-h-16 text-xl" onClick={again.run} disabled={again.busy}>
          {kidsTexts.item.again}
        </Button>
      </div>
    </div>
  );
}

function Done({
  state,
  onBack,
  onAgain,
  onReview,
}: {
  state: ActivityState;
  onBack: (() => void) | undefined;
  onAgain: () => Promise<void>;
  onReview: () => void;
}) {
  const again = useSubmit(onAgain);
  if (onBack) return <Won state={state} again={again} onBack={onBack} />;
  return (
    <>
      <h2 className="text-3xl font-bold">{t.done}</h2>
      {state.percent === null ? (
        <p className="text-lg">{t.pending}</p>
      ) : (
        <PenScore>{t.percent(state.percent)}</PenScore>
      )}
      {state.needed != null && state.percent !== null && state.percent < state.needed && (
        <p className="font-semibold">{t.needed(state.needed)}</p>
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
