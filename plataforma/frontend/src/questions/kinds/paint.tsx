import { ChartPie } from 'lucide-react';

import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import { texts } from '../texts';
import { define, numberOrEmpty } from './define';
import { useRoving } from './useRoving';

const t = texts.paint;

type Shape = 'bar' | 'circle' | 'grid';

/** Cuántas partes por fila. Una cuadrícula de 100 sale de 10 × 10. */
const columnsOf = (shape: Shape, parts: number) => {
  if (shape !== 'grid') return parts;
  const root = Math.ceil(Math.sqrt(parts));
  for (let n = root; n <= 10; n++) if (parts % n === 0) return n;
  return root;
};

const slice = (i: number, parts: number) => {
  const at = (n: number) => {
    const angle = (2 * Math.PI * n) / parts - Math.PI / 2;
    return `${(100 + 95 * Math.cos(angle)).toFixed(2)} ${(100 + 95 * Math.sin(angle)).toFixed(2)}`;
  };
  return `M100 100L${at(i)}A95 95 0 ${parts === 2 ? '1' : '0'} 1 ${at(i + 1)}Z`;
};

function Figure({
  shape,
  parts,
  painted,
  onToggle,
}: {
  shape: Shape;
  parts: number;
  painted: number[];
  onToggle?: ((at: number) => void) | undefined;
}) {
  const columns = columnsOf(shape, parts);
  const roving = useRoving(parts, columns);
  const props = (i: number) =>
    onToggle && {
      role: 'checkbox',
      'aria-checked': painted.includes(i),
      'aria-label': t.part(i + 1),
      onClick: () => onToggle(i),
      ...roving.item(i),
    };
  const fill = (i: number) => (painted.includes(i) ? 'brand' : 'surface');

  if (shape === 'circle')
    return (
      <div {...roving.box} className="mx-auto w-full max-w-72">
        <svg viewBox="0 0 200 200" aria-hidden={onToggle ? undefined : 'true'}>
          {Array.from({ length: parts }, (_, i) => (
            <path
              key={i}
              d={slice(i, parts)}
              strokeWidth={2}
              {...props(i)}
              onKeyDown={(e) => {
                if (e.key !== ' ' && e.key !== 'Enter') return;
                e.preventDefault();
                onToggle?.(i);
              }}
              className={`stroke-ink ${fill(i) === 'brand' ? 'fill-brand' : 'fill-surface'} ${onToggle ? 'cursor-pointer outline-offset-[-6px]' : ''}`}
            />
          ))}
        </svg>
      </div>
    );
  const look = (i: number) =>
    `border-ink border ${shape === 'bar' ? 'h-20' : 'aspect-square'} min-w-0 ${fill(i) === 'brand' ? 'bg-brand' : 'bg-surface'}`;
  return (
    <div
      {...roving.box}
      aria-hidden={onToggle ? undefined : true}
      className="border-ink mx-auto grid w-full border"
      style={{
        gridTemplateColumns: `repeat(${String(columns)}, minmax(0, 1fr))`,
        maxWidth: `${String(shape === 'bar' ? 36 : Math.min(28, columns * 4))}rem`,
      }}
    >
      {Array.from({ length: parts }, (_, i) =>
        onToggle ? (
          <button
            key={i}
            type="button"
            {...props(i)}
            className={`${look(i)} focus-visible:relative focus-visible:z-10`}
          />
        ) : (
          <span key={i} className={look(i)} />
        ),
      )}
    </div>
  );
}

export const paintParts = define<
  { shape: Shape; parts: number | ''; needed: number | '' },
  { shape: Shape; parts: number },
  { painted: number[] },
  { needed: number }
>({
  name: 'Pintar partes',
  detail: 'Pintar las partes de una figura: fracciones y porcentajes',
  icon: ChartPie,
  empty: { shape: 'bar', parts: '', needed: '' },
  stemHint: 'Por ejemplo: «Pinta `3/4` de la barra».',
  sample: {
    stem: 'Pinta `3/4` de la barra.',
    hint: 'La barra tiene 8 partes. ¿Cuántas son la cuarta parte de 8?',
    explanation: 'La cuarta parte de 8 es 2. Tres cuartos son 6 partes: `3/4 = 6/8`.',
    content: { shape: 'bar', parts: 8, needed: 6 },
  },
  Form: ({ value, onChange, errors }) => (
    <div className="grid gap-4">
      <div className="grid items-start gap-4 sm:grid-cols-3">
        <Select
          label={t.shape}
          options={t.shapes}
          value={value.shape}
          onChange={(e) => onChange({ ...value, shape: e.target.value as Shape })}
          error={errors.shape}
        />
        {(['parts', 'needed'] as const).map((key) => (
          <Field
            key={key}
            label={t[key]}
            type="number"
            min={1}
            max={100}
            value={value[key]}
            onChange={(e) => onChange({ ...value, [key]: numberOrEmpty(e.target.value) })}
            error={errors[key]}
          />
        ))}
      </div>
      <p className="text-muted">{t.any}</p>
    </div>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => {
    const painted = value?.painted ?? [];
    return (
      <div className="grid gap-3">
        {!disabled && <p className="text-muted">{t.help}</p>}
        <div role="group" aria-label={t.figure}>
          <Figure
            {...prompt}
            painted={painted}
            onToggle={
              disabled
                ? undefined
                : (i) =>
                    onChange({
                      painted: painted.includes(i)
                        ? painted.filter((p) => p !== i)
                        : [...painted, i],
                    })
            }
          />
        </div>
        <p aria-live="polite" className="text-center font-semibold">
          {t.count(painted.length, prompt.parts)}
        </p>
      </div>
    );
  },
  ready: (_, value) => value.painted.length > 0,
  Solution: ({ prompt, solution }) => (
    <div className="grid gap-2">
      <p className="font-semibold">{t.count(solution.needed, prompt.parts)}</p>
      <Figure {...prompt} painted={Array.from({ length: solution.needed }, (_, i) => i)} />
    </div>
  ),
});
