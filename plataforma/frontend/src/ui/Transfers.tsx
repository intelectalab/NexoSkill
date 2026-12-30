import { createPortal } from 'react-dom';

import { type Transfer, useTransfers } from '../transfers';
import { Button } from './Button';

const t = {
  title: 'Archivos que se están subiendo',
  sending: (percent: number) => `Subiendo: ${String(percent)} %`,
  saving: 'Ya subió. Un momento…',
  scanning: 'Ya subió. Lo estamos revisando para que no traiga virus.',
  failed: (reason = 'No se pudo guardar.') => `${reason} No tienes que volver a elegirlo.`,
  cancel: 'Cancelar',
  retry: 'Reintentar',
};

const says = ({ phase, percent, reason }: Transfer) =>
  phase === 'sending' ? t.sending(percent) : phase === 'failed' ? t.failed(reason) : t[phase];

/**
 * Lo que se está subiendo, esté donde esté el botón que lo envió. Va dentro de la ventana abierta, si hay una: lo que
 * queda detrás de ella no se puede tocar.
 */
export function Transfers() {
  const shown = useTransfers().filter((one) => one.shown);
  if (shown.length === 0) return null;
  const host = [...document.querySelectorAll<HTMLElement>('dialog[open]')].at(-1) ?? document.body;
  return createPortal(
    <section
      aria-label={t.title}
      className="bg-surface border-line fixed right-4 bottom-4 left-4 z-50 grid max-h-[50dvh] gap-4 overflow-y-auto rounded-2xl border p-4 shadow-xl sm:left-auto sm:w-96"
    >
      {shown.map((one) => (
        <div key={one.id} className="grid gap-2">
          <p className="min-w-0 truncate font-semibold">{one.name}</p>
          <div
            role="progressbar"
            aria-label={one.name}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={
              one.phase === 'sending' || one.phase === 'failed' ? one.percent : undefined
            }
            className="bg-line h-2.5 overflow-hidden rounded-full"
          >
            <div
              className={`h-full rounded-full transition-[width] motion-reduce:transition-none ${one.phase === 'failed' ? 'bg-bad' : 'bg-brand'} ${one.phase === 'saving' || one.phase === 'scanning' ? 'animate-pulse' : ''}`}
              style={{ width: `${String(one.percent)}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p
              role="status"
              className={`min-w-0 flex-1 basis-40 text-[0.9375rem] ${one.phase === 'failed' ? 'text-bad font-semibold' : 'text-muted'}`}
            >
              {says(one)}
            </p>
            {one.phase === 'failed' && one.retry && <Button onClick={one.retry}>{t.retry}</Button>}
            {(one.phase === 'sending' || one.phase === 'failed') && one.cancel && (
              <Button look="plain" onClick={one.cancel}>
                {t.cancel}
              </Button>
            )}
          </div>
        </div>
      ))}
    </section>,
    host,
  );
}
