import { ImagePlus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';

import { asApiError } from '../../http';
import { liveTexts as t } from './texts';

/** Sobre una foto: cambiarla o quitarla. Sin foto, el lugar donde va. */
export function Swap({
  label,
  says = [t.add, t.change],
  has,
  send,
  onRemove,
  className = '',
}: {
  /** Qué foto es. */
  label: string;
  /** Lo que dice el botón sin foto y con ella. */
  says?: [add: string, change: string];
  has: boolean;
  send: (file: File) => Promise<void>;
  onRemove?: (() => void) | undefined;
  className?: string;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pill =
    'bg-surface text-ink border-line inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-base font-semibold shadow-sm hover:bg-soft has-focus-visible:outline-2';
  return (
    <span className={`flex flex-wrap items-center gap-2 font-sans ${className}`}>
      <label htmlFor={id} className={pill}>
        <ImagePlus aria-hidden="true" className="size-5 shrink-0" />
        {busy ? t.sending : says[has ? 1 : 0]}
        <span className="sr-only">: {label}</span>
        <input
          id={id}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={busy}
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setBusy(true);
            setError(null);
            void send(file)
              .catch((failure: unknown) => {
                const { fields, message } = asApiError(failure);
                setError(Object.values(fields)[0] ?? message);
              })
              .finally(() => setBusy(false));
          }}
        />
      </label>
      {has && onRemove && (
        <button type="button" onClick={onRemove} aria-label={t.remove(label)} className={pill}>
          <Trash2 aria-hidden="true" className="size-5" />
        </button>
      )}
      {error && (
        <span
          role="alert"
          className="bg-bad-soft text-bad rounded-lg px-3 py-1 text-base font-semibold"
        >
          {error}
        </span>
      )}
    </span>
  );
}
