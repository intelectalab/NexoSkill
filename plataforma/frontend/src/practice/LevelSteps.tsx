import { type ReactNode, useRef } from 'react';

import type { ActivityQuestion } from '../questions/api';
import { Player } from '../questions/Player';
import { StageContext } from '../questions/stage';
import { Bar } from '../ui/Bar';
import { Sheet } from '../ui/Sheet';
import { texts } from './texts';

const t = texts.levelTest;

/** Lo que tiene toda prueba de nivel, de una categoría de cursos o de un tema suelto. */
export interface LevelStepBase {
  id: string;
  total: number;
  answered: number;
  /** La que toca; null: ya respondió todas. */
  question: ActivityQuestion | null;
}

/** Las preguntas de una prueba de nivel, de una en una. Al terminar muestra lo que recibe dentro. */
export function LevelSteps<Step extends LevelStepBase>({
  step,
  send,
  renew,
  onNext,
  children,
}: {
  step: Step;
  send: (question: string, key: string, response: unknown) => Promise<Step>;
  /** La misma pregunta otra vez, para cuando vence su audio. */
  renew: () => Promise<Step>;
  onNext: (next: Step) => void;
  children: ReactNode;
}) {
  // Si la red falla, el reintento lleva la misma clave: la respuesta no cuenta dos veces
  const pending = useRef<{ body: string; key: string } | null>(null);
  const { question } = step;
  if (question === null)
    return <Sheet className="grid justify-items-start gap-3">{children}</Sheet>;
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
            renewAudio: async () => String((await renew()).question?.prompt.audio),
            voice: '',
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
              // Pasa sola a la siguiente: si acertó o no, no se dice
              onNext(await send(question.id, pending.current.key, response));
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
