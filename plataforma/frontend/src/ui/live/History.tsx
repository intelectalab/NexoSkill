import { Redo2, Undo2 } from 'lucide-react';
import { useState } from 'react';

import { liveTexts as t } from './texts';

const PAUSE = 900;

/** Deshacer y rehacer. Lo que se escribe de corrido se deshace junto. */
export function useHistory<T>(value: T, put: (value: T) => void) {
  const [past, setPast] = useState<T[]>([]);
  const [future, setFuture] = useState<T[]>([]);
  const [last, setLast] = useState({ at: 0, tag: '' });
  return {
    /** Antes de cambiar. `tag`: qué se está escribiendo. */
    mark: (tag = '') => {
      const now = Date.now();
      if (tag === '' || tag !== last.tag || now - last.at > PAUSE)
        setPast((all) => [...all.slice(-49), value]);
      setLast({ at: now, tag });
      setFuture([]);
    },
    undo:
      past.length === 0
        ? null
        : () => {
            setPast(past.slice(0, -1));
            setFuture([value, ...future]);
            setLast({ at: 0, tag: '' });
            put(past.at(-1) as T);
          },
    redo:
      future.length === 0
        ? null
        : () => {
            setFuture(future.slice(1));
            setPast([...past, value]);
            put(future[0] as T);
          },
  };
}

export const HistoryButtons = ({
  undo,
  redo,
}: {
  undo: (() => void) | null;
  redo: (() => void) | null;
}) => (
  <div className="flex gap-1">
    {(
      [
        [t.undo, Undo2, undo],
        [t.redo, Redo2, redo],
      ] as const
    ).map(([label, Icon, act]) => (
      <button
        key={label}
        type="button"
        aria-label={label}
        title={label}
        disabled={act === null}
        onClick={act ?? undefined}
        className="border-line hover:bg-soft grid size-11 place-items-center rounded-full border-2 disabled:opacity-40"
      >
        <Icon aria-hidden="true" className="size-5" />
      </button>
    ))}
  </div>
);
