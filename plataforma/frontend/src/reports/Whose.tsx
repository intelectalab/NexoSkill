import { type OwnField } from '../institution/api';
import { Select } from '../ui/Select';
import type { Whose } from './api';
import { texts } from './texts';

/** De quiénes se mira un informe: una sección, o quienes tienen ciertos datos propios de la institución. */
export function WhoseTools({
  groups,
  fields,
  value,
  onChange,
}: {
  groups: { id: string; name: string }[];
  /** Solo los de elegir de una lista. */
  fields: OwnField[];
  value: Whose;
  onChange: (next: Whose) => void;
}) {
  return (
    <>
      {groups.length > 0 && (
        <Select
          label={texts.group}
          options={{
            '': texts.everyone,
            ...Object.fromEntries(groups.map((g) => [g.id, g.name])),
          }}
          value={value.group}
          onChange={(e) => onChange({ ...value, group: e.target.value })}
        />
      )}
      {fields
        .filter((f) => f.kind === 'CHOICE')
        .map((f) => (
          <Select
            key={f.id}
            label={f.name}
            options={{
              '': texts.followUp.any,
              ...Object.fromEntries(f.choices.map((c) => [c, c])),
            }}
            value={value.own[f.id] ?? ''}
            onChange={(e) => onChange({ ...value, own: { ...value.own, [f.id]: e.target.value } })}
          />
        ))}
    </>
  );
}
