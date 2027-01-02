import { HowToButton } from '../institution/HowTo';
import { toolGuides } from '../institution/itemGuides';
import { numberOrEmpty } from '../questions/kinds/define';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Select } from '../ui/Select';
import type { AttendanceWorth, WeightGroup } from './api';
import { texts } from './texts';

const t = texts.weights;
const a = t.attendance;
const USUAL: AttendanceWorth = { weight: 10, group: null, present: 100, late: 50, absent: 0 };

/** La asistencia como una más de las que pesan. Nace apagada; al encenderla ya viene con lo de siempre. */
export function AttendanceWeight({
  value,
  groups,
  share,
  errors,
  onChange,
}: {
  value: AttendanceWorth | null;
  /** Null: el curso no agrupa sus evaluaciones. */
  groups: WeightGroup[] | null;
  share: number;
  errors: Record<string, string | undefined>;
  onChange: (next: AttendanceWorth | null) => void;
}) {
  const number = (key: 'weight' | 'present' | 'late' | 'absent', label: string, max: number) =>
    value && (
      <Field
        label={label}
        type="number"
        min={0}
        max={max}
        step="any"
        value={value[key]}
        onChange={(e) => onChange({ ...value, [key]: numberOrEmpty(e.target.value) })}
        error={errors[`attendance.${key}`]}
      />
    );
  return (
    <section className="grid gap-3" aria-label={a.title}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3">
          <h2 className="text-2xl font-bold">{a.title}</h2>
          <HowToButton guide={toolGuides.attendanceGrade} name={a.title} />
        </div>
        {value && (
          <p className="font-semibold tabular-nums">{t.worth(Math.round(share * 10) / 10)}</p>
        )}
      </div>
      <Check
        checked={value !== null}
        hint={a.hint}
        onChange={(e) =>
          onChange(e.target.checked ? { ...USUAL, group: groups?.[0]?.id ?? null } : null)
        }
      >
        {a.counts}
      </Check>
      {value && (
        <>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            {number('weight', t.weight, 1000)}
            {groups && (
              <Select
                label={t.group}
                options={{
                  '': t.noGroup,
                  ...Object.fromEntries(groups.map((g) => [g.id, g.name || t.group])),
                }}
                value={value.group ?? ''}
                onChange={(e) => onChange({ ...value, group: e.target.value || null })}
                error={errors['attendance.group']}
              />
            )}
          </div>
          <fieldset className="grid gap-3">
            <legend className="mb-2 font-semibold">{a.values}</legend>
            <div className="grid grid-cols-3 items-start gap-3">
              {number('present', a.present, 100)}
              {number('late', a.late, 100)}
              {number('absent', a.absent, 100)}
            </div>
          </fieldset>
          <p className="text-muted">{a.excused}</p>
        </>
      )}
    </section>
  );
}
