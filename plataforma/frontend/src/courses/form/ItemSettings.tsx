import { type ReactNode, useState } from 'react';

import { fromLocal, toLocal } from '../../dates';
import type { SharedSettings } from '../../participation/api';
import { useSay } from '../../template';
import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { More } from '../../ui/More';
import { Select } from '../../ui/Select';
import type { Draft, DraftItem, ItemType, Rule } from '../api';
import { texts } from '../texts';
import { ConditionFields } from './ConditionFields';
import type { Values } from './values';

const t = texts.item;

/** Lo que tienen todos: en qué módulo va, cuándo se ve y cuándo se da por terminado. */
export function ItemSettings({
  course,
  type,
  item,
  kinder,
  values: v,
  onChange,
  errors,
  children,
}: {
  course: Draft;
  type: ItemType;
  item: DraftItem | null;
  kinder: boolean;
  values: Values;
  onChange: (next: Partial<Values>) => void;
  errors: Record<string, string>;
  /** Los ajustes propios de este tipo, antes de los comunes. */
  children?: ReactNode;
}) {
  const say = useSay();
  const { rule } = v;
  const set = (next: Partial<Rule>) => onChange({ rule: { ...rule, ...next } });
  const counts = type !== 'LABEL' && type !== 'CERTIFICATE';
  const groups = course.groups ?? [];
  // Lo que lleva o puede llevar nota lo ven todos: el promedio es el mismo para el curso
  const forSome =
    !kinder &&
    !['QUIZ', 'TASK', 'SCORM', 'EXTERNAL', 'CERTIFICATE'].includes(type) &&
    !(type === 'FORUM' && ((v.shared as SharedSettings['FORUM']).weight ?? null) !== null);
  const groupError = Object.entries(errors).find(([key]) => key.startsWith('rule.groups'))?.[1];
  const only = forSome ? (rule.groups ?? null) : null;
  const others = course.sections
    .flatMap((s) => s.items)
    .filter((i) => i.id !== item?.id && i.type !== 'LABEL' && i.type !== 'CERTIFICATE');
  const [conditioned] = useState(Boolean(rule.conditions));
  const conditions = (
    <ConditionFields
      course={course}
      without={item ? [item.id] : []}
      value={rule.conditions ?? null}
      onChange={(next) => set({ conditions: next })}
      errors={errors}
      prefix="rule.conditions"
    />
  );
  // En una partida programada las dos fechas dicen cuándo se juega: van juntas
  const dated = type === 'GAME' && (v.shared as SharedSettings['GAME']).mode === 'SCHEDULED';
  const opening = (
    <Field
      label={t.opensAt}
      hint={say(t.opensAtHint)}
      type="datetime-local"
      value={toLocal(rule.opens_at)}
      onChange={(e) => set({ opens_at: fromLocal(e.target.value) })}
      error={errors['rule.opens_at']}
    />
  );
  return (
    <aside
      aria-label={t.settings}
      className="border-line bg-surface grid content-start gap-4 rounded-2xl border p-5"
    >
      <h2 className="text-xl font-bold">{t.settings}</h2>
      {children}
      <Select
        label={t.section}
        options={Object.fromEntries(course.sections.map((s) => [s.id, s.title]))}
        value={v.section}
        onChange={(e) => onChange({ section: e.target.value })}
        error={errors.section_id}
      />
      {dated && opening}
      {/* Una tarea tiene su propio plazo, que puede aceptar entregas tardías */}
      {type !== 'TASK' && (
        <Field
          label={t.closesAt}
          hint={say(t.closesAtHint)}
          type="datetime-local"
          value={toLocal(rule.closes_at)}
          onChange={(e) => set({ closes_at: fromLocal(e.target.value) })}
          error={errors['rule.closes_at']}
        />
      )}
      <Check
        hint={t.visibleHint}
        checked={rule.visible}
        onChange={(e) => set({ visible: e.target.checked })}
      >
        {say(t.visible)}
      </Check>
      {forSome && rule.visible && (groups.length > 0 || only !== null) && (
        <div className="grid gap-2">
          <Select
            label={t.whoSees}
            options={t.audience}
            value={only === null ? 'ALL' : 'SOME'}
            onChange={(e) =>
              set(
                e.target.value === 'ALL'
                  ? { groups: null, required: counts && type !== 'LIVE' }
                  : { groups: [], required: false },
              )
            }
          />
          {only !== null && (
            <fieldset>
              <legend className="sr-only">{t.whichGroups}</legend>
              {groups.map((g) => (
                <Check
                  key={g.id}
                  checked={only.includes(g.id)}
                  onChange={(e) =>
                    set({
                      groups: groups
                        .map((x) => x.id)
                        .filter((id) => (id === g.id ? e.target.checked : only.includes(id))),
                    })
                  }
                >
                  {g.name}
                </Check>
              ))}
              {counts && <p className="text-muted">{t.someNote}</p>}
            </fieldset>
          )}
          {groupError && <p className="text-bad font-semibold">{groupError}</p>}
        </div>
      )}
      {/* Si ya tiene condiciones, están a la vista: es lo primero que se busca al no poder abrirlo */}
      {conditioned && conditions}
      <More
        used={
          (rule.opens_at !== null && !dated) ||
          rule.after !== null ||
          rule.comments === true ||
          (counts && type !== 'LIVE' && !rule.required) ||
          rule.completion === 'MANUAL' ||
          rule.completion === 'PASS'
        }
        wrong={Object.keys(errors).some((key) =>
          /^rule\.(opens_at|after|conditions|completion)/.test(key),
        )}
      >
        {counts && (
          <Completion
            type={type}
            kinder={kinder}
            values={v}
            set={set}
            onChange={onChange}
            errors={errors}
          />
        )}
        {!dated && opening}
        <Select
          label={t.after}
          hint={say(t.afterHint)}
          options={{
            '': t.nothingBefore,
            ...Object.fromEntries(others.map((o) => [o.id, t.afterItem(o.title)])),
          }}
          value={rule.after ?? ''}
          onChange={(e) => set({ after: e.target.value || null })}
          error={errors['rule.after']}
        />
        {!conditioned && conditions}
        {counts && (
          <div>
            {counts && only === null && (
              <Check
                hint={t.requiredHint}
                checked={rule.required}
                onChange={(e) => set({ required: e.target.checked })}
              >
                {t.required}
              </Check>
            )}
            {counts && !kinder && (
              <Check
                checked={rule.comments ?? false}
                onChange={(e) => set({ comments: e.target.checked })}
              >
                {t.comments}
              </Check>
            )}
          </div>
        )}
      </More>
    </aside>
  );
}

function MinPercent({ values: v, set }: { values: Values; set: (next: Partial<Rule>) => void }) {
  return (
    <Field
      label={t.minPercent}
      hint={t.minPercentHint}
      inputMode="numeric"
      maxLength={3}
      value={v.rule.min_percent ?? ''}
      onChange={(e) => {
        const n = Number(e.target.value.replace(/\D/g, ''));
        set({ min_percent: n === 0 ? null : Math.min(100, n) });
      }}
    />
  );
}

function Completion({
  type,
  kinder,
  values: v,
  set,
  onChange,
  errors,
}: {
  type: ItemType;
  kinder: boolean;
  errors: Record<string, string>;
  values: Values;
  set: (next: Partial<Rule>) => void;
  onChange: (next: Partial<Values>) => void;
}) {
  const say = useSay();
  if (type === 'FORUM') {
    const forum = v.shared as SharedSettings['FORUM'];
    return (
      <Select
        label={t.completion}
        options={t.forumCompletions}
        value={forum.complete ?? 'POST'}
        onChange={(e) =>
          onChange({ shared: { ...forum, complete: e.target.value as 'POST' | 'BOTH' } })
        }
      />
    );
  }
  if (type === 'VIDEO') {
    const video = v.shared as SharedSettings['VIDEO'];
    const min = video.min ?? null;
    const asks = video.pauses.some((p) => p.kind === 'QUESTION');
    const passes = v.rule.completion === 'PASS';
    return (
      <div className="grid gap-3">
        <Select
          label={t.completion}
          error={errors['rule.completion']}
          options={{
            '': t.wholeVideo,
            ...Object.fromEntries(
              [...new Set([50, 60, 70, 80, 90, ...(min === null ? [] : [min])])]
                .sort((a, b) => a - b)
                .map((n) => [n, t.minVideo(n)]),
            ),
            // La nota sale de sus preguntas: sin ninguna no hay qué aprobar
            ...((asks || passes) && { PASS: t.passesVideo }),
          }}
          value={passes ? 'PASS' : (min ?? '')}
          onChange={(e) => {
            const pass = e.target.value === 'PASS';
            onChange({
              rule: { ...v.rule, completion: pass ? 'PASS' : 'WATCH', min_percent: null },
              shared: {
                ...video,
                min: pass || e.target.value === '' ? null : Number(e.target.value),
              },
            });
          }}
        />
        {passes && <MinPercent values={v} set={set} />}
      </div>
    );
  }
  const fixed = t.fixedCompletions[type];
  if (['QUIZ', 'TASK', 'SCORM', 'EXTERNAL'].includes(type) || (type === 'ACTIVITY' && !kinder)) {
    const passes = v.rule.completion === 'PASS';
    return (
      <div className="grid gap-3">
        <Select
          label={t.completion}
          options={{ SUBMIT: fixed ?? t.sent, PASS: t.passes }}
          value={passes ? 'PASS' : 'SUBMIT'}
          onChange={(e) =>
            set({ completion: e.target.value as Rule['completion'], min_percent: null })
          }
        />
        {passes && <MinPercent values={v} set={set} />}
      </div>
    );
  }
  if (fixed)
    return (
      <p>
        <span className="block font-semibold">{t.completion}</span>
        <span className="text-muted">{fixed}</span>
      </p>
    );
  const { READ, ...rest } = t.completions;
  const ways = { ...rest, MANUAL: say(rest.MANUAL) };
  return (
    <Select
      label={t.completion}
      options={type === 'BOOK' ? { READ, ...ways } : ways}
      value={v.rule.completion}
      onChange={(e) => set({ completion: e.target.value as Rule['completion'] })}
    />
  );
}
