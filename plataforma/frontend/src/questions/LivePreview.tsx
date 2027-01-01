import { useContext, useEffect, useState } from 'react';

import { levelOfStudents } from '../theme/level';
import { Sheet } from '../ui/Sheet';
import { type Board, type Prompt, type QuestionInput, questions } from './api';
import { Player } from './Player';
import { FaceContext, PlainContext } from './presentation';
import { SAMPLE_FILE, StageContext } from './stage';
import { Stem } from './Stem';
import { useDrawn } from './styles';
import { texts } from './texts';

const t = texts.editor;
const WAIT = 600;

/** «Así la reciben»: la pregunta como va quedando, al lado de lo que se escribe. La arma el servidor, con lo mismo que recibe el alumno. */
export function LivePreview({ input, seed }: { input: QuestionInput; seed: number }) {
  const [shown, setShown] = useState<{
    prompt: Prompt;
    board: Board | undefined;
    kind: string;
    key: string;
  } | null>(null);
  const [level] = useState(levelOfStudents);
  const { style } = useContext(FaceContext);
  const { box } = useDrawn(level === 'KINDER' ? 'PLAIN' : style);
  const [waits, setWaits] = useState(false);
  // Aún sin explicación ya se puede ver
  const key = JSON.stringify({ ...input, explanation: '', unexplained: true });
  useEffect(() => {
    let here = true;
    const timer = setTimeout(() => {
      questions.preview(JSON.parse(key) as QuestionInput, seed).then(
        ({ kind, prompt, board }) => {
          if (!here) return;
          setShown({ kind, prompt, board, key });
          setWaits(false);
        },
        () => {
          if (here) setWaits(true);
        },
      );
    }, WAIT);
    return () => {
      here = false;
      clearTimeout(timer);
    };
  }, [key, seed]);

  return (
    <section aria-label={t.live} className="grid min-w-0 content-start gap-3">
      <h3 className="text-lg font-bold">{t.live}</h3>
      {waits ? (
        <>
          {/* Aún incompleta: lo que ya se escribió, sin su respuesta */}
          {(input.stem.trim() !== '' || Boolean(input.case)) && (
            <Sheet data-level={level} inert className="text-xl leading-snug font-semibold">
              <Stem
                prompt={{ stem: input.stem, case: input.case ?? '', figures: input.figures ?? [] }}
              />
            </Sheet>
          )}
          <p className="text-muted">{t.liveEmpty}</p>
        </>
      ) : shown === null ? (
        <p className="text-muted">{texts.loading}</p>
      ) : (
        <>
          <Sheet data-level={level} {...box} inert>
            <PlainContext value={level === 'KINDER'}>
              <StageContext
                value={{ record: () => Promise.resolve(SAMPLE_FILE), renewAudio: null, voice: '' }}
              >
                <Player
                  key={shown.key}
                  still
                  kind={shown.kind}
                  prompt={shown.prompt}
                  board={shown.board}
                  response={null}
                  result={null}
                  onCheck={() => Promise.reject(new Error('Solo se mira'))}
                />
              </StageContext>
            </PlainContext>
          </Sheet>
        </>
      )}
    </section>
  );
}
