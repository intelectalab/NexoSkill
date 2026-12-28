import { useEffect, useRef, useState } from 'react';

import { MaterialDialog } from '../courses/MaterialDialog';
import type { MaterialDraft, MaterialKind, MaterialOrder } from '../courses/materials';
import { asApiError } from '../http';
import { questions } from '../questions/api';
import { drawingNames } from '../questions/board/catalog';
import type { Level } from '../theme/palette';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { ai } from './api';
import { memory } from './memory';
import { texts } from './texts';
import { waitFor } from './waitFor';
import { WriteQuestions } from './WriteQuestions';

const t = texts.material;

const drafted = (id: string, signal: AbortSignal) =>
  waitFor(id, (job) => job.material, t.failed, signal);

/** «Crear con IA» dentro de una sección: un material que se lee antes de agregarlo, o preguntas para su banco. */
export function WriteMaterial({
  courseId,
  level,
  inText = false,
  onAdd,
  onClose,
}: {
  courseId: string;
  level: Level;
  /** Para un texto que se está escribiendo, y no como un material nuevo. */
  inText?: boolean;
  onAdd: (draft: MaterialDraft, kind: MaterialKind) => Promise<void>;
  onClose: () => void;
}) {
  const place = `ai-${inText ? 'text' : 'material'}:${courseId}`;
  const [credits, error] = useLoad(ai.credits, courseId);
  const [asking, setAsking] = useState(false);
  const [saved, setSaved] = useState<number | null>(null);
  // Cerrar la ventana no pierde lo pedido: al volver a abrirla se retoma
  const [pending] = useState(() => memory.get(place));
  const [kept, setKept] = useState<(MaterialDraft & { kind: MaterialKind }) | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const life = useRef(new AbortController());
  /** El mismo pedido, si la respuesta se perdió en el camino. */
  const last = useRef<{ order: string; key: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    life.current = controller;
    if (pending !== null) {
      const [kind = 'LESSON', id = ''] = pending.split(' ');
      void drafted(id, controller.signal).then(
        (draft) => setKept({ ...draft, kind: kind as MaterialKind }),
        (e: unknown) => {
          if (controller.signal.aborted) return;
          memory.set(place, null);
          setFailed(asApiError(e).message);
        },
      );
    }
    return () => controller.abort();
  }, [pending, place]);

  const write = async (order: MaterialOrder): Promise<MaterialDraft> => {
    const asked = JSON.stringify(order);
    if (last.current?.order !== asked) last.current = { order: asked, key: crypto.randomUUID() };
    const { id } = await ai.material(
      last.current.key,
      courseId,
      order,
      level === 'KINDER' && order.kind !== 'PLAN' ? drawingNames : undefined,
    );
    // Ya está pedido: si vuelve a tocar el botón, es otro
    last.current = { ...last.current, order: '' };
    memory.set(place, `${order.kind} ${id}`);
    try {
      return await drafted(id, life.current.signal);
    } catch (e) {
      if (!life.current.signal.aborted) memory.set(place, null);
      throw e;
    }
  };

  if (saved !== null)
    return (
      <Dialog title={texts.write.title} onClose={onClose}>
        <div className="grid gap-5">
          <p role="status">{texts.write.done(saved)}</p>
          <Button className="justify-self-start" onClick={onClose}>
            {texts.write.close}
          </Button>
        </div>
      </Dialog>
    );
  if (asking) return <ForBank courseId={courseId} onSaved={setSaved} onClose={onClose} />;
  if (credits?.open && (pending === null || kept !== null || failed !== null))
    return (
      <MaterialDialog
        level={level}
        initial={kept}
        failed={failed}
        write={write}
        credits={{ cost: credits.tariff, left: credits.balance }}
        onQuestions={inText ? undefined : () => setAsking(true)}
        onAdd={async (draft, kind) => {
          await onAdd(draft, kind);
          memory.set(place, null);
        }}
        onClose={onClose}
      />
    );
  return (
    <Dialog title={t.title} size="wide" onClose={onClose}>
      <Loaded value={credits} error={error}>
        {(now) =>
          now.open ? (
            <div className="grid gap-5">
              <p role="status" className="bg-soft rounded-xl p-5 text-lg font-semibold">
                {t.working}
              </p>
              <Button look="plain" className="justify-self-start" onClick={onClose}>
                {texts.write.close}
              </Button>
            </div>
          ) : (
            <p>{texts.closed}</p>
          )
        }
      </Loaded>
    </Dialog>
  );
}

function ForBank({
  courseId,
  onSaved,
  onClose,
}: {
  courseId: string;
  onSaved: (n: number) => void;
  onClose: () => void;
}) {
  const [bank, error] = useLoad((signal) => questions.bank(courseId, signal), courseId);
  if (bank)
    return (
      <WriteQuestions bank={bank} onSaved={(saved) => onSaved(saved.length)} onClose={onClose} />
    );
  return (
    <Dialog title={texts.write.title} onClose={onClose}>
      {error ? <Notice>{error}</Notice> : <p role="status">{t.opening}</p>}
    </Dialog>
  );
}
