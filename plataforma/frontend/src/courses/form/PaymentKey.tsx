import { Select } from '../../ui/Select';
import type { PayKeys } from '../api';
import { conditionTexts } from '../conditionTexts';
import { useSay } from '../../template';

const t = conditionTexts.pay;

export type PayChoice = { part: number | null; free: boolean };

/** Qué cuotas se quedarían sin nada que abrir con esa elección. */
const emptied = ({ parts, modules }: PayKeys, id: string, next: PayChoice) => {
  const opened = (all: PayKeys['modules']) =>
    new Set(Object.values(all).flatMap((m) => (m.free || m.part === null ? [] : [m.part])));
  const before = opened(modules);
  const after = opened({ ...modules, [id]: { ...next, paid: 0 } });
  return Array.from({ length: parts }, (_, i) => i + 1).filter(
    (n) => before.has(n) && !after.has(n),
  );
};

/** La condición de pago de un módulo: solo a qué cuota pertenece. Los montos viven en la venta. */
export function PaymentKey({
  keys,
  id,
  value,
  error,
  onChange,
}: {
  keys: PayKeys;
  id: string;
  value: PayChoice;
  error: string | undefined;
  onChange: (next: PayChoice) => void;
}) {
  const say = useSay();
  const now = keys.modules[id];
  if (!now) return null;
  const changed = value.part !== now.part || value.free !== now.free;
  const [empty] = changed ? emptied(keys, id, value) : [];
  const warns = [
    ...(empty === undefined ? [] : [t.empty(empty)]),
    ...(changed && now.paid > 0 ? [t.paid(now.paid, value.free)] : []),
  ];
  return (
    <fieldset className="border-line grid gap-3 rounded-xl border p-3">
      <legend className="px-1 font-semibold">{t.title}</legend>
      <Select
        label={t.label}
        options={{
          ...(now.part === null && !now.free ? { none: t.none } : {}),
          p0: t.first,
          ...Object.fromEntries(
            Array.from({ length: keys.parts }, (_, i) => [`p${String(i + 1)}`, t.part(i + 1)]),
          ),
          free: t.free,
        }}
        value={value.free ? 'free' : value.part === null ? 'none' : `p${String(value.part)}`}
        error={error}
        onChange={(e) => {
          const next = e.target.value;
          onChange({
            free: next === 'free',
            part: next === 'none' ? null : next === 'free' ? 0 : Number(next.slice(1)),
          });
        }}
      />
      <p className="text-muted">{say(value.free ? t.freeDetail : t.hint)}</p>
      <div role="status" className="grid gap-2 empty:hidden">
        {warns.map((line) => (
          <p key={line} className="bg-warn-soft text-warn rounded-xl px-4 py-3">
            {line}
          </p>
        ))}
      </div>
    </fieldset>
  );
}
