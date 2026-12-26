import { useRef, useState } from 'react';

import { type Level, levelOfStudents } from '../theme/level';
import { levelNames } from '../theme/levelNames';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Select } from '../ui/Select';
import { Sheet } from '../ui/Sheet';
import { type Board, type Prompt, type QuestionInput, questions } from './api';
import { Player } from './Player';
import { PlainContext } from './presentation';
import { SAMPLE_FILE, StageContext } from './stage';
import { texts } from './texts';

export const newSeed = () => 1 + Math.floor(Math.random() * 1_999_999_999);

/** La pregunta como la recibe un alumno, corregida por el mismo motor. No guarda nada. */
export function Preview({
  input,
  prompt,
  board,
  seed,
  title = texts.player.preview,
  ask = questions.preview,
  visitor = false,
  onClose,
}: {
  input: QuestionInput;
  prompt: Prompt;
  board?: Board | undefined;
  seed: number;
  title?: string;
  /** Quién corrige. */
  ask?: typeof questions.preview;
  /** Desde el sitio de ventas: con los colores del sitio, sin elegir cómo se ve. */
  visitor?: boolean;
  onClose: () => void;
}) {
  const [round, setRound] = useState(0);
  const [level, setLevel] = useState<Level>(levelOfStudents);
  const tries = useRef(0);
  // Un juego se vuelve a jugar entero en cada petición: aquí tampoco se guarda nada
  const moves = useRef<{ move: object; at: number }[]>([]);
  const { transcript, text } = input.content as { transcript?: string; text?: string };
  return (
    <Dialog title={title} onClose={onClose} wide>
      <div className="grid gap-6">
        {!visitor && (
          <Select
            label={texts.player.seenAs}
            options={levelNames}
            value={level}
            onChange={(e) => setLevel(e.target.value as Level)}
          />
        )}
        <Sheet data-level={visitor ? undefined : level}>
          <PlainContext value={!visitor && level === 'KINDER'}>
            <StageContext
              value={{
                record: () => Promise.resolve(SAMPLE_FILE),
                renewAudio: null,
                voice: transcript ?? text ?? '',
              }}
            >
              <Player
                key={round}
                kind={input.kind}
                prompt={prompt}
                response={null}
                result={null}
                board={board}
                onMove={async (_, move) => {
                  const next = [...moves.current, { move, at: Date.now() }];
                  const played = await ask(input, seed, { moves: next });
                  moves.current = next;
                  if (played.board === undefined) throw new Error('Sin tablero');
                  return { board: played.board, result: played.result };
                }}
                onCheck={async (response) => {
                  const { result } = await ask(input, seed, {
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
                    moves.current = [];
                    setRound(round + 1);
                  }}
                >
                  {texts.player.previewAgain}
                </Button>
              </Player>
            </StageContext>
          </PlainContext>
        </Sheet>
        <Button look="plain" className="justify-self-start" onClick={onClose}>
          {texts.close}
        </Button>
      </div>
    </Dialog>
  );
}
