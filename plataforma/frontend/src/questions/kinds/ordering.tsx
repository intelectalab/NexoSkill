import { ArrowDown, ArrowUp, GripVertical, ListOrdered, X } from 'lucide-react';
import { type PointerEvent, useRef, useState } from 'react';

import { chipName } from '../media/clue';
import { ClueField, mediaErrorOf } from '../media/ClueField';
import { ChipFace, ChipOf, ClipButtons, Owed } from '../media/ClueView';
import { texts } from '../texts';
import { type Chip, clueOf, define, removeAt, replaceAt, type Written, writtenOf } from './define';
import { PartNote } from './mistakes';
import { moved, Rows } from './rows';

const t = texts.order;

interface Sequence {
  sequence: string[];
}

/** Una lista que se ordena arrastrando, o con sus flechas. «onLeave» agrega un botón para sacar una fila. */
export function SortList({
  items,
  sequence,
  onChange,
  disabled,
  notes,
  onLeave,
}: {
  items: Chip[];
  sequence: string[];
  onChange: (sequence: string[]) => void;
  disabled: boolean;
  /** Qué decirle de cada fila, cuando la pregunta ya se cerró. */
  notes?: Record<string, string> | undefined;
  onLeave?: ((id: string) => void) | undefined;
}) {
  const [dragging, setDragging] = useState<string | null>(null);
  // El arrastre dura varios renders: necesita siempre el último orden
  const latest = useRef(sequence);

  const place = (id: string, to: number) => {
    const from = latest.current.indexOf(id);
    if (from === to || to < 0 || to >= latest.current.length) return;
    latest.current = moved(latest.current, from, to);
    onChange(latest.current);
  };
  const grab = (id: string) => (down: PointerEvent) => {
    if (disabled || down.button !== 0) return;
    latest.current = sequence;
    setDragging(id);
    const move = (e: globalThis.PointerEvent) => {
      const row = document
        .elementsFromPoint(e.clientX, e.clientY)
        .find((el) => el.hasAttribute('data-row'));
      const over = row?.getAttribute('data-row');
      if (over && over !== id) place(id, latest.current.indexOf(over));
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      setDragging(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  const step = (id: string, to: number) => {
    latest.current = sequence;
    place(id, to);
  };
  const icon = 'hover:bg-soft grid size-11 place-items-center rounded-full disabled:opacity-30';

  return (
    <ol className="grid gap-2">
      {sequence.map((id, i) => {
        const chip = items.find((c) => c.id === id) ?? { id, text: '' };
        const name = chipName(items, id);
        return (
          <li
            key={id}
            data-row={id}
            className={`bg-surface flex flex-wrap items-center gap-x-2 rounded-xl border-2 py-1 pr-1 ${dragging === id ? 'border-brand-ink bg-soft' : 'border-line'}`}
          >
            <span
              onPointerDown={grab(id)}
              className={`flex min-h-12 min-w-40 flex-1 items-center gap-2 pl-2 select-none ${disabled ? '' : 'cursor-grab touch-none'}`}
            >
              {!disabled && (
                <GripVertical aria-hidden="true" className="text-muted size-5 shrink-0" />
              )}
              <span className="text-muted tabular-nums">{i + 1}.</span>
              <span className="min-w-0 font-semibold break-words">
                <ChipFace clue={chip} />
              </span>
            </span>
            <ClipButtons media={chip.media} label={name} />
            {!disabled && (
              <span className="ml-auto flex shrink-0">
                <button
                  type="button"
                  className={icon}
                  aria-label={t.up(name)}
                  disabled={i === 0}
                  onClick={() => step(id, i - 1)}
                >
                  <ArrowUp aria-hidden="true" className="size-5" />
                </button>
                <button
                  type="button"
                  className={icon}
                  aria-label={t.down(name)}
                  disabled={i === sequence.length - 1}
                  onClick={() => step(id, i + 1)}
                >
                  <ArrowDown aria-hidden="true" className="size-5" />
                </button>
                {onLeave && (
                  <button
                    type="button"
                    className={icon}
                    aria-label={t.leave(name)}
                    disabled={sequence.length === 1}
                    onClick={() => onLeave(id)}
                  >
                    <X aria-hidden="true" className="size-5" />
                  </button>
                )}
              </span>
            )}
            {notes?.[id] && (
              <div className="w-full pb-1 pl-2">
                <PartNote text={notes[id]} />
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export const ordering = define<{ items: Written[] }, { items: Chip[] }, Sequence, Sequence>({
  name: 'Ordenar',
  detail: 'Poner los pasos o hechos en su orden',
  icon: ListOrdered,
  empty: { items: ['', '', ''] },
  stemHint: 'Di en qué orden: de menor a mayor, del primero al último…',
  sample: {
    stem: 'Ordena las etapas de la vida de una mariposa, de la primera a la última.',
    hint: 'La oruga sale del huevo.',
    explanation: 'Huevo, oruga, crisálida y mariposa: se llama metamorfosis completa.',
    content: { items: ['Huevo', 'Oruga', 'Crisálida', 'Mariposa'] },
  },
  Form: ({ value: { items }, onChange, errors }) => (
    <Rows
      label={t.label}
      hint={t.hint}
      error={errors.items}
      count={items.length}
      min={3}
      max={8}
      add={t.add}
      onAdd={() => onChange({ items: [...items, ''] })}
      onRemove={(i) => onChange({ items: removeAt(items, i) })}
      onMove={(from, to) => onChange({ items: moved(items, from, to) })}
    >
      {(i) => (
        <ClueField
          label={t.item(i + 1)}
          value={clueOf(items[i])}
          maxLength={300}
          onChange={(next) => onChange({ items: replaceAt(items, i, writtenOf(next)) })}
          error={errors[`items.${String(i)}`]}
          mediaError={mediaErrorOf(errors, `items.${String(i)}.media`)}
        />
      )}
    </Rows>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => (
    <div className="grid gap-3">
      <SortList
        items={prompt.items}
        sequence={value?.sequence ?? prompt.items.map((c) => c.id)}
        onChange={(sequence) => onChange({ sequence })}
        disabled={disabled}
      />
      <Owed images={prompt.items.map((c) => c.media?.image)} />
    </div>
  ),
  start: (prompt) => ({ sequence: prompt.items.map((c) => c.id) }),
  ready: () => true,
  Solution: ({ prompt, solution }) => (
    <ol className="list-decimal pl-6">
      {solution.sequence.map((id) => (
        <li key={id}>
          <ChipOf chips={prompt.items} id={id} />
        </li>
      ))}
    </ol>
  ),
});
