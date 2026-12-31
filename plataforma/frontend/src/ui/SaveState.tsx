import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from './Button';
import { saveTexts as t } from './saveTexts';
import type { Autosave } from './useAutosave';

/** Lo que dura «Guardado» antes de quedarse en «Todo guardado». */
const SEEN = 4000;

/**
 * Cómo va lo que se guarda solo, donde se mira para saber si quedó. Nunca se vacía después de guardar: quien duda mira
 * aquí y ve que no debe nada.
 */
export function SaveState({
  auto,
  idle,
  saved = t.saved,
  all = t.all,
}: {
  auto: Pick<Autosave, 'state' | 'message' | 'fields' | 'flush'>;
  /** Lo que se explica mientras todavía no se cambió nada. */
  idle: string;
  saved?: string;
  all?: string;
}) {
  const { state, message, fields } = auto;
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (state !== 'saved') return;
    const timer = setTimeout(() => setSettled(true), SEEN);
    return () => {
      clearTimeout(timer);
      setSettled(false);
    };
  }, [state]);

  const failed = state === 'failed';
  // Un dato mal escrito no se guardó, aunque lo demás sí
  const wrong = !failed && state !== 'saving' && Object.keys(fields).length > 0;
  const done = state === 'saved' && !wrong;
  return (
    <span className="flex flex-wrap items-center gap-3">
      <span
        role="status"
        className={
          failed || wrong
            ? 'text-bad font-semibold'
            : done
              ? 'inline-flex items-center gap-1.5 font-semibold'
              : state === 'saving'
                ? ''
                : 'text-muted'
        }
      >
        {done && <Check aria-hidden="true" className="text-ok size-5 shrink-0" strokeWidth={3} />}
        {failed
          ? [t.failed, message].filter(Boolean).join(': ')
          : wrong
            ? t.wrong
            : done
              ? settled
                ? all
                : saved
              : state === 'saving'
                ? t.saving
                : idle}
      </span>
      {failed && (
        <Button look="plain" onClick={() => void auto.flush()}>
          {t.retry}
        </Button>
      )}
    </span>
  );
}
