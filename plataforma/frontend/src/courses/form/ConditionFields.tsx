import { Plus, X } from 'lucide-react';

import { fromLocal, toLocal } from '../../dates';
import type { SharedSettings } from '../../participation/api';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { IconButton } from '../../ui/IconButton';
import { Select } from '../../ui/Select';
import type { Condition, Conditions, Draft, DraftItem } from '../api';
import { conditionTexts as t } from '../conditionTexts';

const MOST = 10;
/** De donde puede salir una nota. */
const GRADED = ['QUIZ', 'TASK', 'SCORM', 'EXTERNAL', 'FORUM', 'ACTIVITY'];
const asks = (item: DraftItem) =>
  item.type === 'VIDEO' &&
  (item.shared as SharedSettings['VIDEO'] | null)?.pauses.some((p) => p.kind === 'QUESTION') ===
    true;

/** Lo que se tiene que cumplir para que algo se abra. Sin ninguna, es solo un botón. */
export function ConditionFields({
  course,
  without,
  value,
  onChange,
  errors,
  prefix,
}: {
  course: Draft;
  /** Lo que se está cambiando: no se puede esperar a sí mismo. */
  without: string[];
  value: Conditions | null;
  onChange: (next: Conditions | null) => void;
  errors: Record<string, string>;
  /** Cómo se llama en el formulario que se envía. */
  prefix: string;
}) {
  const items = course.sections
    .flatMap((s) => s.items)
    .filter((i) => !without.includes(i.id) && i.type !== 'LABEL' && i.type !== 'CERTIFICATE');
  const graded = items.filter((i) => GRADED.includes(i.type) || asks(i));
  const groups = course.groups ?? [];
  const list = value?.list ?? [];
  const kinds: Partial<Record<Condition['kind'], string>> = {
    ...(items.length > 0 && { DONE: t.kinds.DONE }),
    ...(graded.length > 0 && { GRADE: t.kinds.GRADE }),
    FROM: t.kinds.FROM,
    ...(groups.length > 0 && { GROUP: t.kinds.GROUP }),
  };
  const put = (next: Condition[]) =>
    onChange(next.length === 0 ? null : { join: value?.join ?? 'ALL', list: next });
  const change = (n: number, next: Partial<Condition>) =>
    put(list.map((one, i) => (i === n ? { ...one, ...next } : one)));
  const start = (kind: Condition['kind']): Condition =>
    kind === 'GRADE' ? { kind, min: 70, max: null } : { kind };
  const percent = (n: number, side: 'min' | 'max', label: string) => (
    <Field
      label={label}
      inputMode="numeric"
      maxLength={3}
      value={String(list[n]?.[side] ?? '')}
      onChange={(e) => {
        const typed = e.target.value.replace(/\D/g, '');
        change(n, { [side]: typed === '' ? null : Number(typed) });
      }}
      error={errors[`${prefix}.list.${String(n)}.${side}`]}
    />
  );
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-2 font-semibold">{t.title}</legend>
      {list.length === 0 && <p className="text-muted">{t.hint}</p>}
      {list.length > 1 && (
        <Select
          label={t.join}
          options={t.joins}
          value={value?.join ?? 'ALL'}
          onChange={(e) => onChange({ join: e.target.value as Conditions['join'], list })}
        />
      )}
      {list.map((one, n) => {
        const at = `${prefix}.list.${String(n)}`;
        const options = one.kind === 'GRADE' ? graded : items;
        return (
          <fieldset key={n} className="border-line relative grid gap-3 rounded-xl border p-3">
            <legend className="sr-only">{t.number(n + 1)}</legend>
            <div className="flex items-end gap-1">
              <div className="min-w-0 flex-1">
                <Select
                  label={t.kind}
                  options={{ [one.kind]: t.kinds[one.kind], ...kinds }}
                  value={one.kind}
                  onChange={(e) =>
                    put(
                      list.map((x, i) =>
                        i === n ? start(e.target.value as Condition['kind']) : x,
                      ),
                    )
                  }
                />
              </div>
              <IconButton
                label={t.remove(n + 1)}
                icon={X}
                onClick={() => put(list.filter((_, i) => i !== n))}
              />
            </div>
            {(one.kind === 'DONE' || one.kind === 'GRADE') && (
              <Select
                label={t.item}
                options={{
                  '': t.chooseItem,
                  ...Object.fromEntries(options.map((i) => [i.id, i.title])),
                }}
                value={one.item ?? ''}
                onChange={(e) => change(n, { item: e.target.value })}
                error={errors[`${at}.item`]}
              />
            )}
            {one.kind === 'GRADE' && (
              <div className="grid grid-cols-2 items-end gap-3">
                {percent(n, 'min', t.min)}
                {percent(n, 'max', t.max)}
              </div>
            )}
            {one.kind === 'FROM' && (
              <Field
                label={t.at}
                type="datetime-local"
                value={toLocal(one.at ?? null)}
                onChange={(e) => change(n, { at: fromLocal(e.target.value) ?? '' })}
                error={errors[`${at}.at`]}
              />
            )}
            {one.kind === 'GROUP' && (
              <Select
                label={t.group}
                options={{
                  '': t.chooseGroup,
                  ...Object.fromEntries(groups.map((g) => [g.id, g.name])),
                }}
                value={one.group ?? ''}
                onChange={(e) => change(n, { group: e.target.value })}
                error={errors[`${at}.group`]}
              />
            )}
          </fieldset>
        );
      })}
      {errors[prefix] && <p className="text-bad font-semibold">{errors[prefix]}</p>}
      {list.length < MOST && (
        <Button
          look="plain"
          className="inline-flex items-center gap-2 justify-self-start"
          onClick={() => put([...list, start(items.length > 0 ? 'DONE' : 'FROM')])}
        >
          <Plus aria-hidden="true" className="size-5" /> {t.add}
        </Button>
      )}
    </fieldset>
  );
}
