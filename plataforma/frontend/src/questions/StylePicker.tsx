import { type ReactNode, useContext, useId } from 'react';

import { allows, Office, Permissions } from '../permissions';
import { hrefOf } from '../router';
import { levelOfStudents } from '../theme/level';
import { kinds } from './kinds';
import type { AnyKind } from './kinds/define';
import { DrawnContext, FaceContext, faceOf, type Layout } from './presentation';
import {
  type BuiltIn,
  BUILT_IN,
  draw,
  type Drawn,
  type OwnStyle,
  type Style,
  useOwnStyles,
} from './styles';
import { texts } from './texts';

const t = texts.face;
const LAYOUTS: Layout[] = ['AUTO', 'TILES', 'GRID', 'LIST'];

const sample = {
  stem: t.sample.stem,
  options: t.sample.options.map((text, i) => ({ id: String(i), text })),
};

/** La misma pregunta de siempre, con lo mismo que usa el alumno. Solo se mira: en un recuadro va en pequeño. */
export function StyleSample({
  layout = 'AUTO',
  drawn,
  children,
}: {
  layout?: Layout;
  drawn: Drawn;
  /** Algo más que mirar, debajo. */
  children?: ReactNode;
}) {
  const { Answer } = kinds.single as AnyKind;
  return (
    <div
      aria-hidden="true"
      inert
      data-level={levelOfStudents()}
      {...drawn.box}
      className="bg-surface grid h-full content-start gap-4 p-5"
    >
      <p className={drawn.big ? 'text-2xl font-bold' : 'text-xl font-semibold'}>{sample.stem}</p>
      <FaceContext value={faceOf({ layout })}>
        <DrawnContext value={drawn}>
          <Answer
            prompt={sample}
            value={{ selected: '1' }}
            onChange={() => undefined}
            disabled={false}
            discarded={[]}
          />
        </DrawnContext>
      </FaceContext>
      {children}
    </div>
  );
}

/** Un recuadro que se elige: arriba lo que se va a ver, abajo su nombre. */
function Choice({
  name,
  label,
  checked,
  onPick,
  children,
}: {
  name: string;
  label: string;
  checked: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  // La muestra también lleva una opción marcada: por eso el borde no sale de ella
  return (
    <div
      className={`has-focus-visible:outline-brand-ink relative grid grid-rows-[1fr_auto] overflow-hidden rounded-xl border-2 has-focus-visible:outline-3 has-focus-visible:outline-offset-3 ${checked ? 'border-brand-ink ring-brand-ink ring-2' : 'border-line'}`}
    >
      <div className="[zoom:0.32]">{children}</div>
      <label className="border-line bg-surface flex min-h-11 cursor-pointer items-center gap-1.5 border-t px-2 py-2 text-[0.9375rem] leading-tight font-semibold after:absolute after:inset-0">
        <input
          type="radio"
          name={name}
          checked={checked}
          onChange={onPick}
          className="accent-brand size-4.5 shrink-0"
        />
        <span className="min-w-0 break-words">{label}</span>
      </label>
    </div>
  );
}

function Choices({
  legend,
  hint,
  error,
  children,
}: {
  legend: string;
  hint: string;
  error?: string | undefined;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <fieldset
      role="radiogroup"
      aria-describedby={id}
      aria-invalid={error ? true : undefined}
      className="grid min-w-0 gap-2"
    >
      <legend className="mb-1 font-semibold">{legend}</legend>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(9rem,100%),1fr))] gap-3">
        {children}
      </div>
      <p id={id} className={error ? 'text-bad font-semibold' : 'text-muted'}>
        {error ?? hint}
      </p>
    </fieldset>
  );
}

/** Los siete y los de la institución que siguen en uso, con su nombre. */
export const styleNames = (own: OwnStyle[] | null): Record<string, string> => ({
  ...t.styles,
  ...Object.fromEntries((own ?? []).filter((s) => s.paint).map((s) => [s.id, s.name])),
});

export function StylePicker({
  value,
  onChange,
  layout = 'AUTO',
  label = t.style,
  only = false,
  error,
}: {
  value: Style;
  onChange: (next: Style) => void;
  /** Con cuál se muestran. */
  layout?: Layout;
  label?: string;
  /** Solo los que trae el producto, para partir de uno. */
  only?: boolean;
  error?: string | undefined;
}) {
  const name = useId();
  const own = useOwnStyles();
  const permissions = useContext(Permissions);
  const makes = useContext(Office) && allows(permissions, 'institution.manage');
  const names = styleNames(only ? null : own);
  // Uno que ya se quitó es, desde entonces, aquel del que partió
  const now = value in names ? value : draw(value, own).base;
  const builtIn = (BUILT_IN as readonly string[]).includes(now);
  return (
    <div className="grid gap-1">
      <Choices
        legend={label}
        hint={builtIn ? t.styleHints[now as BuiltIn] : t.ownHint}
        error={error}
      >
        {Object.entries(names).map(([style, title]) => (
          <Choice
            key={style}
            name={name}
            label={title}
            checked={style === now}
            onPick={() => onChange(style)}
          >
            <StyleSample layout={layout} drawn={draw(style, own)} />
          </Choice>
        ))}
      </Choices>
      {makes && !only && (
        <a
          href={hrefOf('/estilos')}
          target="_blank"
          rel="noopener"
          className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold"
        >
          {t.make} <span className="sr-only">{t.makeTab}</span>
        </a>
      )}
    </div>
  );
}

export function LayoutPicker({
  value,
  onChange,
  style,
  error,
}: {
  value: Layout;
  onChange: (next: Layout) => void;
  style: Style;
  error?: string | undefined;
}) {
  const name = useId();
  const own = useOwnStyles();
  return (
    <Choices legend={t.layout} hint={t.layoutHints[value]} error={error}>
      {LAYOUTS.map((layout) => (
        <Choice
          key={layout}
          name={name}
          label={t.layouts[layout]}
          checked={layout === value}
          onPick={() => onChange(layout)}
        >
          <StyleSample layout={layout} drawn={draw(style, own)} />
        </Choice>
      ))}
    </Choices>
  );
}
