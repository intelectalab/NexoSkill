import { useId } from 'react';

import { work } from '../workTexts';

export interface Example<C> {
  /** El rubro. */
  name: string;
  stem: string;
  hint: string;
  explanation: string;
  content: C;
}

/** Ejemplos de otros rubros. Desaparecen en cuanto el docente cambia algo: así nunca borran lo suyo. */
export function Examples<C>({
  list,
  value,
  start,
  onChange,
  onStem,
}: {
  list: Example<C>[];
  value: C;
  /** Lo que trae una pregunta nueva: en blanco y con el ejemplo del tipo. */
  start: C[];
  onChange: (next: C) => void;
  onStem?: ((stem: string, about: { hint: string; explanation: string }) => void) | undefined;
}) {
  const id = useId();
  const now = JSON.stringify(value);
  if (![...start, ...list.map((e) => e.content)].some((c) => JSON.stringify(c) === now))
    return null;
  return (
    <div role="group" aria-labelledby={id} className="grid gap-2">
      <p id={id} className="font-semibold">
        {work.examples}
      </p>
      <div className="flex flex-wrap gap-2">
        {list.map(({ name, stem, content, ...about }) => (
          <button
            key={name}
            type="button"
            aria-pressed={JSON.stringify(content) === now}
            onClick={() => {
              onChange(content);
              onStem?.(stem, about);
            }}
            className="border-muted aria-pressed:border-brand-ink aria-pressed:bg-soft min-h-11 rounded-full border-2 px-4 font-semibold"
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
