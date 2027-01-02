import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { asApiError } from '../http';
import { Notice } from '../ui/Notice';
import { type RoomScreenData, sessions } from './sessions';
import { sessionTexts } from './sessionTexts';

const t = sessionTexts.screen;
/** El código anterior sigue valiendo unos segundos: con esto nunca se ve uno que ya no sirve. */
const EVERY = 5000;

/** El código del salón a pantalla completa, para proyectarlo. Se cambia solo. */
export function RoomScreen({ sheetId, onClose }: { sheetId: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<RoomScreenData | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [lost, setLost] = useState(false);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const look = () =>
      sessions.screen(sheetId, controller.signal).then(
        (next) => {
          if (controller.signal.aborted) return;
          setData(next);
          setLost(false);
          setProblem(null);
        },
        (e: unknown) => {
          if (controller.signal.aborted) return;
          // Un código viejo no se deja a la vista: quien lo escriba no podría marcar
          setLost(true);
          setData((old) => old && { ...old, code: null });
          setProblem(asApiError(e).message);
        },
      );
    void look();
    const timer = setInterval(() => void look(), EVERY);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [sheetId]);

  return (
    <dialog
      ref={ref}
      aria-label={data?.title ?? sessionTexts.show}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="bg-surface text-ink m-0 h-dvh max-h-none w-screen max-w-none p-0"
    >
      <div className="flex min-h-full flex-col gap-4 p-4 sm:p-8">
        <header className="flex items-start justify-between gap-4">
          <h2 className="min-w-0 text-2xl font-bold break-words sm:text-4xl">{data?.title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="border-line hover:bg-soft rounded-button flex min-h-11 shrink-0 items-center gap-2 border-2 px-4 font-semibold"
          >
            <X aria-hidden="true" className="size-5" /> {t.close}
          </button>
        </header>
        <div className="grid flex-1 content-center justify-items-center gap-6 text-center">
          {data?.code ? (
            <>
              <p className="max-w-3xl text-xl sm:text-3xl">{t.how}</p>
              <p className="text-brand-ink text-[clamp(4.5rem,24vw,20rem)] leading-none font-bold tracking-widest">
                <span aria-hidden="true">{data.code}</span>
                <span className="sr-only">{t.code(data.code)}</span>
              </p>
              <p className="text-muted text-lg sm:text-2xl">{t.changes}</p>
            </>
          ) : (
            data &&
            !lost && (
              <p className="text-3xl font-bold">
                {data.session.state === 'SOON' ? t.soon(data.session) : t.ended}
              </p>
            )
          )}
          {lost && <Notice>{data ? t.offline : problem}</Notice>}
          {data && (
            <p className="text-2xl font-bold tabular-nums sm:text-4xl">
              {t.marked(data.marked, data.total)}
            </p>
          )}
        </div>
      </div>
    </dialog>
  );
}
