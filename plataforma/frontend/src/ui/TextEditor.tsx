import { type ComponentType, useEffect, useId, useState } from 'react';

import { useSay } from '../template';
import type { EditorProps } from './text/Editor';
import { texts } from './text/texts';
import { TextArea } from './TextArea';

type Loaded = ComponentType<EditorProps> | 'failed';
let known: Loaded | null = null;

/**
 * El editor de textos, uno solo para todo el sistema. Recibe y entrega el texto con marcas de `text/read.ts`.
 * Pesa, así que se pide recién al abrir algo que se escribe; si no llega, queda el campo de siempre.
 */
export function TextEditor({
  label,
  hint,
  error,
  value,
  onChange,
  size = 'short',
  rows = 4,
  maxLength,
  autoFocus = false,
  disabled = false,
  placeholder,
  variables = [],
  onFigure,
  media = false,
}: {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  value: string;
  onChange: (text: string) => void;
  /**
   * «question»: el de una pregunta, con sus figuras y variables. «mail»: el de un correo, solo con lo que se ve igual en
   * cualquier programa.
   */
  size?: 'short' | 'full' | 'question' | 'mail';
  /** Los datos que cambian con cada persona o cada alumno. */
  variables?: string[];
  /** Elegir una figura: recibe dónde poner su marca. */
  onFigure?: ((put: (mark: string) => void) => void) | undefined;
  /** Con «question» o «short»: también imágenes, audios y videos, como en una retroalimentación. */
  media?: boolean;
  rows?: number;
  maxLength?: number;
  autoFocus?: boolean;
  disabled?: boolean;
  placeholder?: string;
}) {
  const say = useSay();
  const id = useId();
  const [Editor, setEditor] = useState<Loaded | null>(() => known);
  useEffect(() => {
    if (known !== null) return;
    let here = true;
    import('./text/Editor')
      .then((m) => {
        known = m.default;
      })
      .catch(() => 'failed' as const)
      .then((failed) => {
        if (here) setEditor(() => failed ?? known);
      });
    return () => {
      here = false;
    };
  }, []);

  if (Editor === 'failed')
    return (
      <TextArea
        {...{ label, hint, error, value, rows, maxLength, autoFocus, disabled, placeholder }}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
      <p id={id} className="font-semibold">
        {say(label)}
      </p>
      {hint && (
        <p id={`${id}-hint`} className="text-muted">
          {say(hint)}
        </p>
      )}
      {Editor === null ? (
        <p role="status" className="border-line text-muted min-h-40 rounded-xl border p-4">
          {texts.loading}
        </p>
      ) : (
        <Editor
          {...{
            value,
            onChange,
            size,
            rows,
            autoFocus,
            disabled,
            maxLength,
            placeholder,
            variables,
            onFigure,
            media,
          }}
          labelledBy={id}
          describedBy={described || undefined}
          invalid={error !== undefined && error !== ''}
        />
      )}
      {error && (
        <p id={`${id}-error`} className="text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
