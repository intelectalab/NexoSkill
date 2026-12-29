import { useState } from 'react';

import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import { texts } from './texts';

const t = texts.basic;
/** Ningún nombre empieza con un espacio: no se confunde con una categoría. */
const NEW = ' nueva';

/** Se elige de la lista y, si falta, se escribe ahí mismo. Sin ninguna creada, se escribe directamente. */
export function CategoryField({
  value,
  known,
  onChange,
  eager = false,
  error,
}: {
  value: string;
  /** Las de la institución. Null: todavía no llegan. */
  known: string[] | null;
  onChange: (name: string) => void;
  /** Avisa con cada letra. Si no, al terminar: donde se guarda solo, una a medio escribir se crearía. */
  eager?: boolean;
  error?: string | undefined;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const same = (name: string) =>
    known?.find((k) => k.toLowerCase() === name.trim().toLowerCase()) ?? name.trim();
  const done = () => {
    if (eager || typed === null) return;
    if (typed.trim() !== '') onChange(same(typed));
    setTyped(null);
  };
  const first = known?.length === 0 && (eager || value === '');
  if (typed === null && !first)
    return (
      <Select
        label={t.category}
        options={{
          '': t.noCategory,
          ...Object.fromEntries((known ?? []).map((name) => [name, name])),
          ...(value === '' ? {} : { [value]: value }),
          [NEW]: t.newOption,
        }}
        value={value}
        onChange={(e) => {
          if (e.target.value !== NEW) return onChange(e.target.value);
          setTyped('');
          if (eager) onChange('');
        }}
        error={error}
      />
    );
  return (
    <div className="grid justify-items-stretch gap-1">
      <Field
        label={first ? t.categoryFirst : t.newCategory}
        value={typed ?? (eager ? value : '')}
        maxLength={60}
        autoComplete="off"
        autoFocus={!first}
        onChange={(e) => {
          setTyped(e.target.value);
          if (eager) onChange(same(e.target.value));
        }}
        onBlur={done}
        onKeyDown={(e) => {
          if (e.key === 'Enter') done();
        }}
        error={error}
        suffix={
          !first && (
            <button
              type="button"
              // Antes de que el campo pierda el foco: volver a la lista no crea la que se dejó a medias
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setTyped(null);
                if (eager) onChange('');
              }}
              className="text-brand-ink min-h-11 font-semibold"
            >
              {t.toList}
            </button>
          )
        }
      />
    </div>
  );
}
