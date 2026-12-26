import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { numberOrEmpty } from '../questions/kinds/define';
import { type ExternalSettings, type ToolPolicy, tools } from './api';
import { texts } from './texts';

const t = texts.field;

/** Qué herramienta abre, adónde y si cuenta para la nota. */
export function ToolFields({
  value: v,
  onChange,
  errors,
}: {
  value: ExternalSettings;
  onChange: (next: ExternalSettings) => void;
  errors: Record<string, string>;
}) {
  const [choices, error] = useLoad(tools.choices, 'tools');
  const set = (next: Partial<ExternalSettings>) => onChange({ ...v, ...next });
  const chosen = choices?.find((c) => c.id === v.tool_id);
  // La que ya tenía sigue a la vista aunque la hayan desactivado
  const gone = v.tool && !v.tool.open && v.tool_id !== null ? v.tool.name : null;
  const mute = chosen !== undefined && !chosen.scores;
  return (
    <>
      {error && <Notice>{error}</Notice>}
      {gone !== null && <Notice>{t.off(gone)}</Notice>}
      <Select
        label={t.tool}
        value={v.tool_id ?? ''}
        options={{
          '': t.pick,
          ...(gone !== null && v.tool_id !== null ? { [v.tool_id]: gone } : {}),
          ...Object.fromEntries((choices ?? []).map((c) => [c.id, c.name])),
        }}
        onChange={(e) => {
          const next = choices?.find((c) => c.id === e.target.value);
          set({
            tool_id: next?.id ?? null,
            tool: next ? { name: next.name, open: true, names: next.names } : null,
            ...(next && !next.scores ? { policy: 'NONE' as const } : {}),
          });
        }}
        error={errors['external.tool_id']}
      />
      <Field
        label={t.url}
        hint={t.urlHint}
        type="url"
        inputMode="url"
        maxLength={1000}
        placeholder="https://"
        value={v.url}
        onChange={(e) => set({ url: e.target.value })}
        error={errors['external.url']}
      />
      <TextEditor
        label={t.text}
        hint={t.textHint}
        rows={3}
        maxLength={5000}
        value={v.text}
        onChange={(text) => set({ text })}
        error={errors['external.text']}
      />
      {mute ? (
        <p className="bg-soft rounded-xl p-4">{t.noScores}</p>
      ) : (
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Select
            label={t.policy}
            options={t.policies}
            value={v.policy}
            onChange={(e) => {
              const policy = e.target.value as ToolPolicy;
              // Sin nota no pesa: al volver a contarla, el peso de siempre
              set({ policy, weight: policy !== 'NONE' && Number(v.weight) === 0 ? 10 : v.weight });
            }}
            error={errors['external.policy']}
          />
          {v.policy !== 'NONE' && (
            <Field
              label={t.weight}
              hint={t.weightHint}
              type="number"
              min={0}
              max={1000}
              step="any"
              value={v.weight}
              onChange={(e) => set({ weight: numberOrEmpty(e.target.value) })}
              error={errors['external.weight']}
            />
          )}
        </div>
      )}
    </>
  );
}
