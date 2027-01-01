import { X } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';

import { Button } from './Button';
import { dialogTexts as t } from './dialogTexts';
import { LeaveContext, SavingContext } from './leave';

const widths = {
  normal: 'w-[min(34rem,calc(100vw-2rem))]',
  wide: 'w-[min(46rem,calc(100vw-2rem))]',
  full: 'w-[min(66rem,calc(100vw-2rem))]',
  /** Un panel al costado: una ficha donde se sigue trabajando, no algo que se llena y se cierra. */
  side: 'w-[min(50rem,100vw)]',
};
/** Lo que se marca o se busca no es algo escrito que se pueda perder. */
const FREE = ['search', 'checkbox', 'radio', 'range', 'color', 'file'];

/**
 * Ventana del navegador: encierra el foco, se cierra con su botón, con Escape o tocando fuera, y devuelve el foco al
 * salir. El título y el pie se quedan quietos: se desplaza lo del medio. Si hay algo escrito sin guardar, pregunta antes
 * de cerrar.
 */
export function Dialog({
  title,
  onClose,
  wide = false,
  size = wide ? 'wide' : 'normal',
  autosaved = false,
  children,
}: {
  title: string;
  wide?: boolean;
  size?: keyof typeof widths;
  /** Lo de dentro no se pierde al cerrar: sigue en la pantalla de atrás, o ya quedó guardado. */
  autosaved?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  /** Lo escrito sin guardar: cada formulario por su cuenta, y lo suelto junto. */
  const written = useRef(new Map<Element | null, number>());
  const strokes = useRef(0);
  const pressed = useRef(false);
  const [asking, setAsking] = useState(false);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // Se empieza por lo que hay que hacer, no por la salida; sin nada que llenar, por la salida
    body.current
      ?.querySelector<HTMLElement>(
        '[autofocus], input:not([type=hidden]):not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled), a[href]',
      )
      ?.focus({ preventScroll: true });
    if (body.current) body.current.scrollTop = 0;
    return () => dialog?.close();
  }, []);

  const leave = () => {
    // Un formulario que ya no está se cerró a propósito
    const left = [...written.current.keys()].some((form) => form === null || form.isConnected);
    if (left && !autosaved) setAsking(true);
    else onClose();
  };
  const saving = useCallback((form: Element) => {
    const upTo = strokes.current;
    return () => {
      if ((written.current.get(form) ?? 0) <= upTo) written.current.delete(form);
    };
  }, []);
  /** Dentro de una ventana puede abrirse otra: cada una atiende lo suyo. */
  const mine = (target: EventTarget) => (target as Element).closest('dialog') === ref.current;

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (event.target !== ref.current) return;
        event.preventDefault();
        leave();
      }}
      onInput={(event) => {
        const field = event.target as HTMLInputElement;
        // Lo que se guarda al elegirlo (`data-saved`) no se pierde al cerrar
        if (mine(field) && !FREE.includes(field.type) && !field.closest('[data-saved]'))
          written.current.set(field.closest('form'), ++strokes.current);
      }}
      onPointerDown={(event) => {
        pressed.current = event.target === ref.current;
      }}
      onClick={(event) => {
        // Arrastrar desde un campo hasta fuera no cuenta como tocar fuera
        if (pressed.current && event.target === ref.current) leave();
        pressed.current = false;
      }}
      className={`bg-surface text-ink overflow-hidden p-0 backdrop:bg-black/60 ${widths[size]} ${size === 'side' ? 'm-0 ml-auto h-dvh max-h-none max-w-none' : 'm-auto max-h-[92dvh] rounded-2xl'}`}
    >
      <div className={`flex flex-col ${size === 'side' ? 'h-full' : 'max-h-[92dvh]'}`}>
        <header className="border-line flex items-start justify-between gap-3 border-b py-3 pr-3 pl-6">
          <h2 id={titleId} className="min-w-0 py-1.5 text-2xl leading-tight font-bold break-words">
            {title}
          </h2>
          <button
            type="button"
            onClick={leave}
            aria-label={t.close}
            className="hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full"
          >
            <X aria-hidden="true" className="size-5.5" />
          </button>
        </header>
        <div ref={body} className="dialog-body min-h-0 flex-1 overflow-y-auto px-6 pt-5 pb-6">
          <LeaveContext value={leave}>
            <SavingContext value={saving}>{children}</SavingContext>
          </LeaveContext>
        </div>
        {asking && (
          <div
            role="alertdialog"
            aria-label={t.ask}
            className="border-line bg-warn-soft flex flex-wrap items-center gap-3 border-t px-6 py-4"
          >
            <p className="min-w-0 flex-1 basis-56">
              <strong className="block">{t.ask}</strong> {t.detail}
            </p>
            <Button autoFocus onClick={() => setAsking(false)}>
              {t.stay}
            </Button>
            <Button look="plain" onClick={onClose}>
              {t.discard}
            </Button>
          </div>
        )}
      </div>
    </dialog>
  );
}
