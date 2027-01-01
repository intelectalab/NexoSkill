import { type ReactNode, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { asApiError } from '../http';
import { levelOfStudents } from '../theme/level';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { Sheet } from '../ui/Sheet';
import { type LookedQuestion, questions } from './api';
import { kinds } from './kinds';
import type { AnyKind } from './kinds/define';
import { Player } from './Player';
import { FaceContext, PlainContext } from './presentation';
import { SAMPLE_FILE, StageContext } from './stage';
import { useDrawn } from './styles';
import { texts } from './texts';

const t = texts.look;

/** Una pregunta como la ve el alumno, con su respuesta. Solo se lee, y se pasa a la siguiente sin cerrar. */
export function LookQuestion({
  id,
  at,
  total,
  published = false,
  onGo,
  onEdit,
  onClose,
}: {
  /** Null: la lista todavía está llegando. */
  id: string | null;
  /** Su lugar en la lista, desde 0. */
  at: number;
  total: number;
  /** La que reciben los alumnos, aunque se esté escribiendo otra. */
  published?: boolean;
  onGo: (at: number) => void;
  /** Sin esto, solo se mira. */
  onEdit?: ((question: LookedQuestion) => void) | undefined;
  onClose: () => void;
}) {
  const [asked, setAsked] = useState({ id, number: 1 });
  const number = asked.id === id ? asked.number : 1;
  const [seen, setSeen] = useState<LookedQuestion | null>(null);
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);
  useEffect(() => {
    if (id === null) return;
    const controller = new AbortController();
    questions.look(id, number, published, controller.signal).then(
      (next) => {
        setSeen(next);
        setProblem(null);
      },
      (e: unknown) => {
        if (!controller.signal.aborted) setProblem({ id, text: asApiError(e).message });
      },
    );
    return () => controller.abort();
  }, [id, number, published]);

  // Al pasar a otra no se deja a la vista la anterior con el número nuevo
  const shown = seen?.id === id ? seen : null;
  const failed = problem !== null && problem.id === id ? problem.text : null;
  return createPortal(
    <div onSubmit={(e) => e.stopPropagation()}>
      <Dialog title={t.title(at + 1, total)} wide onClose={onClose}>
        <div className="grid gap-5">
          <div className="flex flex-wrap gap-2.5">
            <Button look="plain" disabled={at === 0} onClick={() => onGo(at - 1)}>
              {texts.bank.previous}
            </Button>
            <Button look="plain" disabled={at >= total - 1} onClick={() => onGo(at + 1)}>
              {texts.bank.next}
            </Button>
            {onEdit && shown && (
              <Button look="plain" onClick={() => onEdit(shown)}>
                {t.edit}
              </Button>
            )}
          </div>
          {failed ? (
            <Notice>{failed}</Notice>
          ) : shown === null ? (
            <p role="status">{texts.loading}</p>
          ) : (
            <Looked
              question={shown}
              onOther={() => setAsked({ id, number: (shown.number % shown.versions) + 1 })}
            />
          )}
        </div>
      </Dialog>
    </div>,
    document.body,
  );
}

function Looked({ question: q, onOther }: { question: LookedQuestion; onOther: () => void }) {
  const view = kinds[q.kind] as AnyKind | undefined;
  const [level] = useState(levelOfStudents);
  const { style } = useContext(FaceContext);
  const { box } = useDrawn(level === 'KINDER' ? 'PLAIN' : style);
  if (view === undefined) return null;
  const { text } = (q.solution ?? {}) as { text?: string };
  // Una respuesta abierta solo la tiene si el docente escribió un ejemplo
  const answer = view.Solution !== undefined && (!view.byTeacher || Boolean(text));
  return (
    <>
      <p className="text-muted">
        {[view.name, q.topic, texts.bank.level(q.level), texts.status[q.status]]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {q.versions > 1 && (
        <div className="bg-soft flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl px-4 py-2">
          <p role="status">
            <strong>{t.version(q.number, q.versions)}.</strong> {t.versionHint}
          </p>
          <Button look="plain" onClick={onOther}>
            {t.other}
          </Button>
        </div>
      )}
      <Sheet data-level={level} {...box} inert>
        <PlainContext value={level === 'KINDER'}>
          <StageContext
            value={{ record: () => Promise.resolve(SAMPLE_FILE), renewAudio: null, voice: '' }}
          >
            <Player
              key={`${q.id}:${String(q.number)}`}
              still
              kind={q.kind}
              prompt={q.prompt}
              board={q.board}
              response={null}
              result={null}
              onCheck={() => Promise.reject(new Error('Solo se mira'))}
            />
          </StageContext>
        </PlainContext>
      </Sheet>
      <div className="grid gap-4">
        {answer && view.Solution ? (
          <Part title={view.byTeacher ? texts.player.model : texts.player.solution}>
            <view.Solution prompt={q.prompt} solution={q.solution} />
          </Part>
        ) : (
          <p className="text-muted">{view.byTeacher ? t.byTeacher : t.played}</p>
        )}
        {view.Extra && <view.Extra solution={q.solution} />}
        <Part title={texts.player.explanation}>
          {q.explanation === '' ? (
            <p className="text-muted">{t.noExplanation}</p>
          ) : (
            <RichText text={q.explanation} />
          )}
        </Part>
        {q.hint !== '' && (
          <Part title={texts.player.hint}>
            <RichText text={q.hint} />
          </Part>
        )}
      </div>
    </>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="grid gap-1">
    <h3 className="font-semibold">{title}</h3>
    {children}
  </section>
);
