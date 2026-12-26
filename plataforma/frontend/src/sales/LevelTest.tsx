import { useRef, useState } from 'react';

import { texts as courseTexts } from '../courses/texts';
import { Player } from '../questions/Player';
import { StageContext } from '../questions/stage';
import { useSay } from '../template';
import { Bar } from '../ui/Bar';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Sheet } from '../ui/Sheet';
import { useLoad } from '../ui/useLoad';
import { type LevelStep, levelTest } from './api';
import { areaPath } from './Explore';
import { texts } from './texts';

const t = texts.explore;

/** «¿No sabes por dónde empezar?»: cinco preguntas, de una en una, que proponen un nivel. No es nota. */
export function LevelTest({ category }: { category: string }) {
  const [step, error, setStep] = useLoad(() => levelTest.start(category), category);
  return (
    <section className="mx-auto grid max-w-3xl gap-6">
      <header className="grid gap-1">
        <h1 className="text-3xl font-bold break-words">{t.testTitle(category)}</h1>
        <p className="text-muted">{t.noMark}</p>
      </header>
      <Loaded value={step} error={error}>
        {(now) => <Steps category={category} step={now} onNext={setStep} />}
      </Loaded>
      {step?.result == null && (
        <Link
          to={areaPath(category)}
          className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold"
        >
          {t.leave}
        </Link>
      )}
    </section>
  );
}

function Steps({
  category,
  step,
  onNext,
}: {
  category: string;
  step: LevelStep;
  onNext: (next: LevelStep) => void;
}) {
  const say = useSay();
  const [voice] = useState('');
  // Si la red falla, el reintento lleva la misma clave: la respuesta no cuenta dos veces
  const pending = useRef<{ body: string; key: string } | null>(null);
  const { question, result } = step;
  if (question === null)
    return (
      <Sheet className="grid justify-items-start gap-3">
        {result && (
          <>
            <h2 className="text-3xl font-bold">
              {t.result(courseTexts.card.difficulties[result.difficulty])}
            </h2>
            <p className="text-lg">{t.right(result.right, step.total)}</p>
          </>
        )}
        <p>{say(t.guide)}</p>
        <Link
          to={areaPath(category)}
          className="rounded-button bg-brand text-on-brand inline-flex min-h-12 items-center px-5 font-semibold no-underline hover:brightness-110"
        >
          {say(t.see)}
        </Link>
      </Sheet>
    );
  return (
    <>
      <div className="grid gap-1">
        <p className="font-semibold">{t.at(step.answered + 1, step.total)}</p>
        <Bar label={t.answered} value={step.answered} max={step.total} />
      </div>
      <Sheet key={question.id} className="grid gap-4">
        <StageContext
          value={{
            record: () => Promise.reject(new Error('Sin grabación')),
            renewAudio: async () =>
              String((await levelTest.start(category)).question?.prompt.audio),
            voice,
          }}
        >
          <Player
            kind={question.kind}
            prompt={question.prompt}
            response={null}
            result={null}
            onCheck={async (response) => {
              const body = JSON.stringify([question.id, response]);
              if (pending.current?.body !== body)
                pending.current = { body, key: crypto.randomUUID() };
              const next = await levelTest.answer(
                step.id,
                question.id,
                pending.current.key,
                response,
              );
              // Pasa sola a la siguiente: si acertó o no, no se dice
              onNext(next);
              return {
                state: 'SENT',
                fraction: null,
                feedback: [],
                solution: null,
                explanation: '',
              };
            }}
          />
        </StageContext>
      </Sheet>
    </>
  );
}
