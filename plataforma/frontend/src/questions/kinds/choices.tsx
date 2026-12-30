import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import type { FieldPlace } from '../../ui/FormulaField';
import { More } from '../../ui/More';
import { Select } from '../../ui/Select';
import { texts } from '../texts';
import { numberOrEmpty } from './define';

const t = texts.choices;

/** Lo que falta es lo de siempre: una pregunta de antes no trae ninguna de estas opciones. */
export type Criterion = 'equivalent' | 'exact' | 'equation';
export interface Compared {
  criterion?: Criterion;
  field?: FieldPlace;
  complex?: boolean;
}

export const CriterionSelect = ({
  value,
  onChange,
  error,
  equations = false,
}: {
  value: Criterion | undefined;
  onChange: (next: Criterion) => void;
  error: string | undefined;
  equations?: boolean;
}) => (
  <Select
    label={t.criterion}
    hint={t.criterionHints[value ?? 'equivalent']}
    options={
      equations ? { ...t.criteria, equation: t.equation } : (t.criteria as Record<string, string>)
    }
    value={value ?? 'equivalent'}
    onChange={(e) => onChange(e.target.value as Criterion)}
    error={error}
  />
);

export const PlaceSelect = ({
  value,
  onChange,
}: {
  value: FieldPlace | undefined;
  onChange: (next: FieldPlace) => void;
}) => (
  <Select
    label={t.place}
    hint={t.placeHint}
    options={t.places}
    value={value ?? 'inline'}
    onChange={(e) => onChange(e.target.value as FieldPlace)}
  />
);

export const ComplexCheck = ({
  value,
  onChange,
  hint = t.complexHint,
}: {
  value: boolean | undefined;
  onChange: (next: boolean) => void;
  hint?: string;
}) => (
  <Check checked={value ?? false} hint={hint} onChange={(e) => onChange(e.target.checked)}>
    {t.complex}
  </Check>
);

/** Lo que se le dice al alumno: qué letras usa y cómo la escribe. Nada de esto deja ver la respuesta. */
export const howToWrite = (letters: string[], { criterion, complex }: Compared) =>
  [
    texts.formulas.use(letters),
    ...(criterion === 'equation' ? [t.writeEquation] : []),
    ...(criterion === 'exact' ? [t.writeExact] : []),
    ...(complex ? [t.writeComplex] : []),
  ].join(' ');

export type MarginType = 'percent' | 'absolute';

export const MarginSelect = ({
  value,
  onChange,
}: {
  value: MarginType;
  onChange: (next: MarginType) => void;
}) => (
  <Select
    label={t.margin}
    hint={t.marginHint}
    options={t.margins}
    value={value}
    onChange={(e) => onChange(e.target.value as MarginType)}
  />
);

/** El margen de una cantidad: el número a la vista; cómo se mide, en «Más opciones». */
export const marginField = (
  value: { tolerance?: number | ''; tolerance_type?: MarginType },
  set: (change: { tolerance: number | '' }) => void,
  error: string | undefined,
  hint: string,
) => (
  <Field
    label={value.tolerance_type === 'absolute' ? t.inUnits : texts.amount.tolerance}
    hint={hint}
    type="number"
    step="any"
    min={0}
    max={value.tolerance_type === 'absolute' ? undefined : 50}
    value={value.tolerance ?? ''}
    onChange={(e) => set({ tolerance: numberOrEmpty(e.target.value) })}
    error={error}
  />
);

/** Cómo se mide el margen, plegado: casi siempre queda en porcentaje. */
export const MarginMore = ({
  value,
  onChange,
  error,
}: {
  value: MarginType | undefined;
  onChange: (next: MarginType) => void;
  error: string | undefined;
}) => (
  <More used={value === 'absolute'} wrong={error !== undefined}>
    <MarginSelect value={value ?? 'percent'} onChange={onChange} />
  </More>
);
