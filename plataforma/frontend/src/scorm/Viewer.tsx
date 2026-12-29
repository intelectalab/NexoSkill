import { Maximize2, Minimize2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import type { Launch } from './api';
import { useSaving } from './saving';
import { texts } from './texts';

const t = texts.play;
const SLOW = 20_000;

/**
 * El paquete, en su propio dominio y dentro de un marco. Es código ajeno: del aula solo recibe lo que se le manda por mensajes,
 * y de él solo se acepta lo que llega de ese dominio y de ese marco.
 */
export function Viewer({
  title,
  launch,
  save,
  still = false,
  onLeave,
}: {
  title: string;
  launch: Launch;
  /** Null: se mira y nada se guarda. */
  save: ((data: Record<string, string>, ended: boolean) => Promise<unknown>) | null;
  /** Dentro de otra ventana: ni pantalla completa ni salir. */
  still?: boolean;
  onLeave: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  // En un celular no alcanza el espacio: se abre ocupando todo
  const [big, setBig] = useState(() => !still && window.innerWidth < 640);
  const [state, setState] = useState<'opening' | 'slow' | 'open' | 'leaving'>('opening');
  const saving = useSaving(save);
  const { add, flush } = saving;
  const stopped = useRef<(() => void) | null>(null);
  const origin = new URL(launch.src).origin;

  const tell = (message: object) =>
    frame.current?.contentWindow?.postMessage({ scorm: 1, ...message }, origin);

  useEffect(() => {
    const slow = setTimeout(() => setState((now) => (now === 'opening' ? 'slow' : now)), SLOW);
    const hear = (event: MessageEvent<unknown>) => {
      const from = frame.current?.contentWindow;
      if (event.origin !== origin || !from || event.source !== from) return;
      const said = event.data as {
        scorm?: unknown;
        type?: unknown;
        data?: unknown;
        ended?: unknown;
      };
      if (typeof said !== 'object' || (said as unknown) === null || said.scorm !== 1) return;
      if (said.type === 'ready') {
        from.postMessage(
          { scorm: 1, type: 'start', entry: launch.entry, data: launch.data },
          origin,
        );
        setState('open');
      } else if (said.type === 'commit') {
        const data = typeof said.data === 'object' && said.data !== null ? said.data : {};
        add(
          Object.fromEntries(Object.entries(data).map(([key, value]) => [key, String(value)])),
          said.ended === true,
        );
      } else if (said.type === 'stopped') stopped.current?.();
    };
    // Al cambiar de aplicación en el celular, la página puede no volver
    const hide = () => {
      if (document.visibilityState === 'hidden')
        frame.current?.contentWindow?.postMessage({ scorm: 1, type: 'stop' }, origin);
    };
    window.addEventListener('message', hear);
    document.addEventListener('visibilitychange', hide);
    return () => {
      clearTimeout(slow);
      window.removeEventListener('message', hear);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [origin, launch, add]);

  useEffect(() => {
    if (!big) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => void (document.body.style.overflow = before);
  }, [big]);

  const leave = async () => {
    setState('leaving');
    // Lo último que hizo puede no haberse mandado todavía
    await new Promise<void>((resolve) => {
      stopped.current = resolve;
      setTimeout(resolve, 1500);
      tell({ type: 'stop' });
    });
    await flush();
    onLeave();
  };

  const note = saving.problem
    ? null
    : save === null
      ? t.looking
      : state === 'leaving'
        ? t.leaving
        : saving.offline
          ? t.unsaved
          : saving.saved
            ? t.saved
            : null;

  return (
    <section
      aria-label={title}
      className={
        big
          ? 'bg-surface fixed inset-0 z-50 flex flex-col'
          : 'border-line bg-surface flex flex-col overflow-hidden rounded-2xl border'
      }
    >
      <div className="border-line flex items-center gap-2 border-b px-3 py-2">
        <p
          role="status"
          className={`min-w-0 flex-1 text-[0.9375rem] ${saving.offline ? 'text-warn font-semibold' : 'text-muted'}`}
        >
          {note}
        </p>
        {!still && (
          <>
            <button
              type="button"
              onClick={() => setBig(!big)}
              className="text-brand-ink hover:bg-soft rounded-button hidden min-h-11 items-center gap-2 px-3 font-semibold sm:inline-flex"
            >
              {big ? (
                <Minimize2 aria-hidden="true" className="size-5" />
              ) : (
                <Maximize2 aria-hidden="true" className="size-5" />
              )}
              {big ? t.small : t.big}
            </button>
            <Button
              look="plain"
              className="inline-flex min-h-11 items-center gap-2 px-4"
              disabled={state === 'leaving'}
              onClick={() => void leave()}
            >
              <X aria-hidden="true" className="size-5" /> {t.leave}
            </Button>
          </>
        )}
      </div>
      {saving.problem && <Notice>{saving.problem}</Notice>}
      {(state === 'opening' || state === 'slow') && (
        <p role="status" className="text-muted px-4 py-3">
          {state === 'slow' ? t.slow : texts.loading}
        </p>
      )}
      <iframe
        ref={frame}
        title={title}
        src={launch.src}
        // Sin permiso para cambiar de página a la ventana del aula
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads"
        allow="fullscreen; autoplay"
        referrerPolicy="no-referrer"
        className={`bg-surface w-full ${big ? 'min-h-0 flex-1' : 'h-[max(24rem,72vh)]'}`}
      />
    </section>
  );
}
