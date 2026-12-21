import { useRef, useState } from 'react';

import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { type Prompt, type QuestionInput, questions } from './api';
import { Player } from './Player';
import { texts } from './texts';

export const newSeed = () => 1 + Math.floor(Math.random() * 1_999_999_999);

/** La pregunta como la recibe un alumno, corregida por el mismo motor. No guarda nada. */
export function Preview({
  input,
  prompt,
  seed,
  title = texts.player.preview,
  onClose,
}: {
  input: QuestionInput;
  prompt: Prompt;
  seed: number;
  title?: string;
  onClose: () => void;
}) {
  const [round, setRound] = useState(0);
  const tries = useRef(0);
  return (
    <Dialog title={title} onClose={onClose} wide>
      <div className="grid gap-6">
        <Player
          key={round}
          kind={input.kind}
          prompt={prompt}
          response={null}
          result={null}
          onCheck={async (response) => {
            const { result } = await questions.preview(input, seed, {
              response,
              try: Math.min(2, tries.current + 1),
            });
            // Solo cuenta lo que se corrigió: un número mal escrito no gasta el intento
            tries.current += 1;
            if (result === null) throw new Error('Sin resultado');
            return result;
          }}
        >
          <Button
            look="plain"
            className="justify-self-start"
            onClick={() => {
              tries.current = 0;
              setRound(round + 1);
            }}
          >
            {texts.player.previewAgain}
          </Button>
        </Player>
        <Button look="plain" className="justify-self-start" onClick={onClose}>
          {texts.close}
        </Button>
      </div>
    </Dialog>
  );
}
