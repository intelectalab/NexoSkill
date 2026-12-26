import { type ReactNode, useId, useRef, useState } from 'react';

import { Button } from '../Button';
import { Dialog } from '../Dialog';
import { Latex } from '../RichText';
import { useMath } from './load';
import type { MathHandle } from './MathBox';
import { MathField } from './MathField';
import { face, palette } from './palette';
import { texts as t } from './texts';

const groups = Object.keys(palette);

/** La ventana del editor visual: la paleta por grupos y la fórmula, que se ve mientras se escribe. */
export function VisualFormula({
  latex: saved,
  variables = [],
  hint = t.tip,
  onDone,
  onClose,
  otherwise,
}: {
  latex: string;
  /** Los nombres de las variables de la pregunta. */
  variables?: string[];
  hint?: string;
  /** Devuelve qué está mal, o null si la recibió. */
  onDone: (latex: string) => string | null | Promise<string | null>;
  onClose: () => void;
  /** Qué mostrar si el editor no llega a cargar. */
  otherwise: ReactNode;
}) {
  const id = useId();
  const state = useMath(true);
  const [latex, setLatex] = useState(saved);
  const [group, setGroup] = useState(groups[0] ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const math = useRef<MathHandle | null>(null);

  if (state === 'failed') return otherwise;

  const save = async () => {
    if (busy) return;
    if (latex === '') return setError(t.empty);
    if (/\{\s*\}|\\left\(\s*\\right\)/.test(latex)) return setError(t.gap);
    setBusy(true);
    setError(await onDone(latex));
    setBusy(false);
  };
  const key =
    'border-line bg-soft hover:border-brand-ink grid min-h-11 min-w-11 place-items-center rounded-lg border px-2 text-lg';
  return (
    <Dialog title={t.title} onClose={onClose} wide>
      <div className="grid gap-4">
        <div role="tablist" aria-label={t.groups} className="flex flex-wrap gap-2">
          {groups.map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={group === name}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => setGroup(name)}
              className="bg-soft aria-selected:bg-brand aria-selected:text-on-brand min-h-11 rounded-lg px-3 font-semibold"
            >
              {name}
            </button>
          ))}
        </div>
        <div role="group" aria-label={group} className="flex flex-wrap gap-1.5">
          {(palette[group] ?? []).map(([piece, name]) => (
            <button
              key={name}
              type="button"
              aria-label={name}
              title={name}
              // Sin esto, la fórmula pierde el cursor antes de recibirlo
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => math.current?.insert(piece)}
              className={key}
            >
              <Latex text={face(piece)} />
            </button>
          ))}
        </div>
        <div className="grid gap-1">
          <p id={id} className="sr-only">
            {t.label}
          </p>
          {state === null ? (
            <p role="status" className="border-line text-muted min-h-16 rounded-xl border p-4">
              {t.loading}
            </p>
          ) : (
            <MathField
              value={latex}
              autoFocus
              labelledBy={id}
              describedBy={`${id}-hint`}
              invalid={error !== null}
              onReady={(handle) => {
                math.current = handle;
              }}
              onChange={(next) => {
                setLatex(next);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                e.stopPropagation();
                void save();
              }}
            />
          )}
          {error && (
            <p role="alert" className="text-bad font-semibold">
              {error}
            </p>
          )}
        </div>
        {variables.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{t.variables}</span>
            {variables.map((name) => (
              <button
                key={name}
                type="button"
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => math.current?.insert(`\\var{${name}}`)}
                className={`${key} font-bold`}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        <p id={`${id}-hint`} className="text-muted">
          {hint}
        </p>
        <div className="flex flex-wrap gap-3">
          <Button disabled={busy || state === null} onClick={() => void save()}>
            {saved === '' ? t.insert : t.change}
          </Button>
          <Button look="plain" onClick={onClose}>
            {t.cancel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
