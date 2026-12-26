import { type ReactNode, useEffect, useId, useRef } from 'react';

const widths = {
  normal: 'w-[min(34rem,calc(100vw-2rem))]',
  wide: 'w-[min(46rem,calc(100vw-2rem))]',
  full: 'w-[min(66rem,calc(100vw-2rem))]',
};

/** Ventana del navegador: encierra el foco, se cierra con Escape y devuelve el foco al salir. */
export function Dialog({
  title,
  onClose,
  wide = false,
  size = wide ? 'wide' : 'normal',
  children,
}: {
  title: string;
  wide?: boolean;
  size?: keyof typeof widths;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // Enfoca el primer control: si está más abajo, el texto se lee igual desde el comienzo
    if (dialog) dialog.scrollTop = 0;
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className={`bg-surface text-ink m-auto max-h-[92dvh] overflow-y-auto rounded-2xl p-6 backdrop:bg-black/60 ${widths[size]}`}
    >
      <h2 id={titleId} className="mb-4 text-2xl font-bold break-words">
        {title}
      </h2>
      {children}
    </dialog>
  );
}
