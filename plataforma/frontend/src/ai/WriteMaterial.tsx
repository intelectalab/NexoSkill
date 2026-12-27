import { useEffect, useRef, useState } from 'react';

import { MaterialDialog } from '../courses/MaterialDialog';
import type { MaterialDraft, MaterialKind, MaterialOrder } from '../courses/materials';
import { ApiError, asApiError } from '../http';
import { questions } from '../questions/api';
import type { Level } from '../theme/palette';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { ai } from './api';
import { memory } from './memory';
import { texts } from './texts';
import { WriteQuestions } from './WriteQuestions';

const t = texts.material;
const EVERY = 2500;

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => clearTimeout(timer));
  });

/** Espera a que esté escrito. Un corte de internet no pierde el pedido. */
async function waitFor(id: string, signal: AbortSignal): Promise<MaterialDraft> {
  for (;;) {
    const job = await ai.job(id, signal).catch((e: unknown) => {
      if (signal.aborted || asApiError(e).status === 404) throw e;
      return null;
    });
    if (job?.done) {
      if (job.material) return job.material;
      throw new ApiError(422, null, job.problem ?? t.failed);
    }
    await pause(EVERY, signal);
  }
}

/** «Crear con IA» dentro de una sección: un material que se lee antes de agregarlo, o preguntas para su banco. */
export function WriteMaterial({
  courseId,
  level,
  onAdd,
  onClose,
}: {
  courseId: string;
  level: Level;
  onAdd: (draft: MaterialDraft, kind: MaterialKind) => Promise<void>;
  onClose: () => void;
}) {
  const place = `ai-material:${courseId}`;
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
      void waitFor(id, controller.signal).then(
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
    const { id } = await ai.material(last.current.key, courseId, order);
    // Ya está pedido: si vuelve a tocar el botón, es otro
    last.current = { ...last.current, order: '' };
    memory.set(place, `${order.kind} ${id}`);
    try {
      return await waitFor(id, life.current.signal);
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
        onQuestions={() => setAsking(true)}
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
