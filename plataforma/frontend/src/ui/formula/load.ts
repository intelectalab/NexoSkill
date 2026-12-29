import { type ComponentType, useEffect, useState } from 'react';

import type { MathBoxProps } from './MathBox';

export const known: { box: ComponentType<MathBoxProps> | null } = { box: null };

/** Pide el editor visual, que pesa. «failed»: no llegó, y queda el campo de texto de siempre. */
export function useMath(wanted: boolean): 'ready' | 'failed' | null {
  const [state, setState] = useState<'ready' | 'failed' | null>(null);
  const now = known.box === null ? state : 'ready';
  useEffect(() => {
    if (!wanted || known.box !== null) return;
    let here = true;
    // Un corte de un momento no deja sin editor: se pide otra vez antes de rendirse
    import('./MathBox')
      .catch(() =>
        new Promise<void>((next) => setTimeout(next, 800)).then(() => import('./MathBox')),
      )
      .then((m) => {
        known.box = m.default;
        return 'ready' as const;
      })
      .catch(() => 'failed' as const)
      .then((found) => {
        if (here) setState(found);
      });
    return () => {
      here = false;
    };
  }, [wanted]);
  return now;
}
