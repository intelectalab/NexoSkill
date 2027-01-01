import { useContext, useRef, useState } from 'react';

import { type Level, levelOfStudents } from '../theme/level';
import { useSay } from '../template';
import { levelNames } from '../theme/levelNames';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Select } from '../ui/Select';
import { Sheet } from '../ui/Sheet';
import { useLoad } from '../ui/useLoad';
import { type Board, type Prompt, type QuestionInput, questions } from './api';
import { Player } from './Player';
import { FaceContext, PlainContext, type Style } from './presentation';
import { SAMPLE_FILE, StageContext } from './stage';
import { useDrawn, useOwnStyles } from './styles';
import { styleNames } from './StylePicker';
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
  const say = useSay();
  const [round, setRound] = useState(0);
  const [level, setLevel] = useState<Level>(levelOfStudents);
  // Empieza como lo tiene el cuestionario desde el que se abre
  const face = useContext(FaceContext);
  const [style, setStyle] = useState<Style>(face.style);
  const kept = !visitor && level === 'KINDER';
  const { box } = useDrawn(kept ? 'PLAIN' : style);
  const own = useOwnStyles(!visitor);
  const tries = useRef(0);
  /** De cada pieza se dice una vez, como al alumno. */
  const told = useRef(new Set<string>());
  const checked = useRef(false);
  /** Después de algunos fallos ya no se dice más: la misma regla del servidor (Judge::piece). */
  const missed = useRef(0);
  const places = ((prompt.targets ?? prompt.points) as unknown[] | undefined)?.length ?? 0;
  // Un juego se vuelve a jugar entero en cada petición: aquí tampoco se guarda nada
  const moves = useRef<{ move: object; at: number }[]>([]);
  const { transcript, text } = input.content as { transcript?: string; text?: string };
  return (
    <Dialog title={say(title)} onClose={onClose} wide>
      <div className="grid gap-6">
        {!visitor && (
          <div className="grid items-start gap-4 sm:grid-cols-2">
            {!kept && (
              <Select
                label={texts.player.seenStyle}
                hint={texts.player.seenStyleHint}
                options={styleNames(own)}
                value={style}
                onChange={(e) => {
                  setStyle(e.target.value);
                }}
              />
            )}
            <Levels value={level} onChange={setLevel} />
          </div>
        )}
        <Sheet data-level={visitor ? undefined : level} {...box}>
          <PlainContext value={kept}>
            <FaceContext value={{ ...face, style }}>
              <StageContext
                value={{
                  record: () => Promise.resolve(SAMPLE_FILE),
                  renewAudio: null,
                  voice: transcript ?? text ?? '',
                  piece: async (id, to) => {
                    if (checked.current || told.current.has(id)) return null;
                    if (missed.current >= Math.max(1, places - 1)) return null;
                    const { piece = null } = await ask(input, seed, { piece: { id, to } });
                    if (piece) told.current.add(id);
                    // Una que no iba fue su primera oportunidad
                    if (piece?.right === false) {
                      tries.current = Math.max(1, tries.current);
                      missed.current += 1;
                    }
                    return piece;
                  },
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
                    checked.current = true;
                    if (result === null) throw new Error('Sin resultado');
                    return result;
                  }}
                >
                  <Button
                    look="plain"
                    className="justify-self-start"
                    onClick={() => {
                      tries.current = 0;
                      told.current.clear();
                      checked.current = false;
                      missed.current = 0;
                      moves.current = [];
                      setRound(round + 1);
                    }}
                  >
                    {texts.player.previewAgain}
                  </Button>
                </Player>
              </StageContext>
            </FaceContext>
          </PlainContext>
        </Sheet>
      </div>
    </Dialog>
  );
}

/** Solo los aspectos que se usan: el de la institución y los de sus cursos. Con uno no hay nada que comparar. */
function Levels({ value, onChange }: { value: Level; onChange: (next: Level) => void }) {
  const [used] = useLoad(questions.looks, 'looks');
  const all = [...new Set([levelOfStudents(), ...(used ?? [])])];
  if (all.length < 2) return null;
  return (
    <Select
      label={texts.player.seenAs}
      hint={texts.player.seenAsHint}
      options={Object.fromEntries(all.map((level) => [level, levelNames[level]]))}
      value={value}
      onChange={(e) => onChange(e.target.value as Level)}
    />
  );
}
