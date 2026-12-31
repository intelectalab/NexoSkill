import { Field } from '../../ui/Field';
import { FormulaField } from '../../ui/FormulaField';
import { Select } from '../../ui/Select';
import { texts } from '../texts';
import { marginField, MarginMore, type MarginType } from './choices';
import { removeAt, replaceAt } from './define';
import { Rows } from './rows';

const t = texts.amount;

/** Un número con su unidad, como lo pide el docente. */
export interface Amount {
  formula: string;
  unit: string;
  others: string[];
  tolerance: number | '';
  /** Sin decirlo, en porcentaje. */
  tolerance_type?: MarginType;
}
export const noAmount: Amount = { formula: '', unit: '', others: [], tolerance: '' };

export interface AmountPrompt {
  /** none: no lleva · shown: ya está escrita · write: la escribe · choose: la elige. */
  unit: 'none' | 'shown' | 'write' | 'choose';
  units: string[];
}
export interface Given {
  value: string;
  unit: string;
}

export function AmountForm({
  value,
  onChange,
  errors,
  hint = t.formulaHint,
  withMargin = true,
  unit: about = { label: t.unit, hint: t.unitHint },
}: {
  value: Amount;
  onChange: (next: Amount) => void;
  errors: Record<string, string>;
  hint?: string;
  withMargin?: boolean;
  /** Cómo se pide la unidad, si aquí se trata distinto. */
  unit?: { label: string; hint: string };
}) {
  const set = (change: Partial<Amount>) => onChange({ ...value, ...change });
  return (
    <div className="grid gap-4">
      <FormulaField
        compact
        label={t.formula}
        hint={hint}
        value={value.formula}
        onValue={(formula) => set({ formula })}
        error={errors.formula}
      />
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field
          label={about.label}
          hint={about.hint}
          value={value.unit}
          maxLength={30}
          autoCapitalize="none"
          onChange={(e) => set({ unit: e.target.value })}
          error={errors.unit}
        />
        {withMargin && marginField(value, set, errors.tolerance, t.toleranceHint)}
      </div>
      {(value.unit !== '' || value.others.length > 0) && (
        <Rows
          label={t.others}
          hint={t.othersHint}
          error={errors.others}
          count={value.others.length}
          min={0}
          max={5}
          add={t.addOther}
          onAdd={() => set({ others: [...value.others, ''] })}
          onRemove={(i) => set({ others: removeAt(value.others, i) })}
        >
          {(i) => (
            <Field
              label={t.other(i + 1)}
              value={value.others[i] ?? ''}
              maxLength={30}
              autoCapitalize="none"
              onChange={(e) => set({ others: replaceAt(value.others, i, e.target.value) })}
              error={errors[`others.${String(i)}`]}
            />
          )}
        </Rows>
      )}
      {withMargin && (
        <MarginMore
          value={value.tolerance_type}
          onChange={(tolerance_type) => set({ tolerance_type })}
          error={errors.tolerance_type}
        />
      )}
    </div>
  );
}

export function AmountInput({
  label,
  prompt,
  value,
  onChange,
  disabled,
}: {
  label: string;
  prompt: AmountPrompt;
  value: Given | undefined;
  onChange: (next: Given) => void;
  disabled: boolean;
}) {
  const now = value ?? { value: '', unit: '' };
  return (
    <div className="grid grid-cols-[1fr_8rem] items-start gap-3 sm:max-w-md">
      <Field
        label={label}
        value={now.value}
        maxLength={40}
        inputMode="text"
        autoComplete="off"
        disabled={disabled}
        onChange={(e) => onChange({ ...now, value: e.target.value })}
        suffix={
          prompt.unit === 'shown' ? <span className="font-semibold">{prompt.units[0]}</span> : null
        }
        className="text-xl font-semibold"
      />
      {prompt.unit === 'write' && (
        <Field
          label={t.unitAnswer}
          value={now.unit}
          maxLength={40}
          autoComplete="off"
          autoCapitalize="none"
          disabled={disabled}
          onChange={(e) => onChange({ ...now, unit: e.target.value })}
        />
      )}
      {prompt.unit === 'choose' && (
        <Select
          label={t.unitAnswer}
          options={{ '': t.choose, ...Object.fromEntries(prompt.units.map((u) => [u, u])) }}
          value={now.unit}
          disabled={disabled}
          onChange={(e) => onChange({ ...now, unit: e.target.value })}
        />
      )}
    </div>
  );
}

export const isGiven = (given: Given | undefined) =>
  given !== undefined && given.value.trim() !== '';
