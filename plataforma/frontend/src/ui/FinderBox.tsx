import type { LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

export interface Hit {
  key: string;
  title: string;
  detail: string;
  icon: LucideIcon;
  go: () => void;
}

/** Sin tildes ni mayúsculas: «Óscar» se encuentra escribiendo «oscar». */
export const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Lo que de verdad contiene lo que se escribió. */
export const matching = (hits: Hit[], words: string) =>
  hits.filter((h) => plain(`${h.title} ${h.detail}`).includes(plain(words)));

/** El atajo Ctrl K. Con otra ventana abierta no pone una encima. */
export function useFinderKey(open: () => void, on = true) {
  const latest = useRef(open);
  useEffect(() => {
    latest.current = open;
  });
  useEffect(() => {
    if (!on) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      latest.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [on]);
}

/** La ventana del buscador: se escribe, se elige con las flechas y se abre con Enter. */
export function FinderBox({
  label,
  hint,
  nothing,
  query,
  onQuery,
  hits,
  onClose,
}: {
  label: string;
  hint: string;
  nothing: string;
  query: string;
  onQuery: (query: string) => void;
  hits: Hit[];
  onClose: () => void;
}) {
  const [at, setAt] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useId();
  const chosen = Math.min(at, hits.length - 1);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="bg-surface text-ink mx-auto mt-[10dvh] w-[min(36rem,calc(100vw-1.5rem))] rounded-2xl backdrop:bg-black/60"
    >
      <div className="grid gap-2.5 p-4">
        <input
          type="search"
          role="combobox"
          aria-expanded="true"
          aria-controls={list}
          aria-activedescendant={hits[chosen] ? `${list}-${String(chosen)}` : undefined}
          aria-label={hint}
          placeholder={hint}
          autoComplete="off"
          value={query}
          onChange={(event) => {
            onQuery(event.target.value);
            setAt(0);
          }}
          onKeyDown={(event) => {
            const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
            if (step !== undefined && hits.length > 0) {
              event.preventDefault();
              const next = (chosen + step + hits.length) % hits.length;
              setAt(next);
              document.getElementById(`${list}-${String(next)}`)?.scrollIntoView?.({
                block: 'nearest',
              });
            } else if (event.key === 'Enter') {
              event.preventDefault();
              hits[chosen]?.go();
            }
          }}
          className="border-line bg-surface min-h-12 w-full rounded-xl border-2 px-3.5"
        />
        <ul id={list} role="listbox" className="max-h-[min(27rem,60dvh)] overflow-y-auto">
          {hits.map((h, i) => (
            <li
              key={h.key}
              id={`${list}-${String(i)}`}
              role="option"
              aria-selected={i === chosen}
              onClick={h.go}
              className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-3 py-1.5 ${i === chosen ? 'bg-soft' : 'hover:bg-soft'}`}
            >
              <h.icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.8} />
              <span className="leading-tight">
                <span className="block font-semibold break-words">{h.title}</span>
                {h.detail && (
                  <span className="text-muted block text-sm break-words">{h.detail}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
        <p role="status" className={hits.length === 0 ? 'text-muted px-3 pb-2' : 'sr-only'}>
          {hits.length === 0 && nothing}
        </p>
      </div>
    </dialog>
  );
}
