import { Plus, X } from 'lucide-react';

import { numberOrEmpty, removeAt, replaceAt } from '../questions/kinds/define';
import { Rows } from '../questions/kinds/rows';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import type { Criterion } from './api';
import { exampleRubrics } from './rubrics';
import { nameOfCriterion, startingLevels } from './scoring';
import { texts } from './texts';

const t = texts.taskForm;

/** Con qué se mira el trabajo. Un criterio puede quedarse en una frase o llevar niveles con puntos. */
export function RubricForm({
  value,
  onChange,
  error,
}: {
  value: Criterion[];
  onChange: (next: Criterion[]) => void;
  error: string | undefined;
}) {
  const say = useSay();
  return (
    <div className="grid gap-3">
      <Rows
        label={t.criteria}
        hint={say(t.criteriaHint)}
        error={error}
        count={value.length}
        min={0}
        max={10}
        add={t.addCriterion}
        onAdd={() => onChange([...value, ''])}
        onRemove={(i) => onChange(removeAt(value, i))}
      >
        {(i) => {
          const row = value[i] ?? '';
          const name = nameOfCriterion(row);
          const levels = typeof row === 'string' ? null : row.levels;
          const set = (next: Criterion) => onChange(replaceAt(value, i, next));
          const setLevels = (next: NonNullable<typeof levels>) => set({ name, levels: next });
          return (
            <>
              <Field
                label={t.criterion(i + 1)}
                maxLength={200}
                value={name}
                onChange={(e) =>
                  set(levels === null ? e.target.value : { name: e.target.value, levels })
                }
              />
              {levels === null ? (
                <Button
                  look="plain"
                  className="justify-self-start"
                  onClick={() => set({ name, levels: startingLevels })}
                >
                  <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.addLevels}
                </Button>
              ) : (
                <fieldset className="grid gap-2">
                  <legend className="mb-1 text-[0.9375rem] font-semibold">{t.levels}</legend>
                  {levels.map((level, n) => (
                    <div key={n} className="grid grid-cols-[1fr_5rem_2.75rem] items-end gap-2">
                      <Field
                        label={t.level(n + 1)}
                        maxLength={120}
                        value={level.label}
                        onChange={(e) =>
                          setLevels(replaceAt(levels, n, { ...level, label: e.target.value }))
                        }
                      />
                      <Field
                        label={t.levelPoints}
                        type="number"
                        min={0}
                        max={100}
                        step="any"
                        value={level.points}
                        onChange={(e) =>
                          setLevels(
                            replaceAt(levels, n, {
                              ...level,
                              points: numberOrEmpty(e.target.value),
                            }),
                          )
                        }
                      />
                      <button
                        type="button"
                        disabled={levels.length <= 2}
                        aria-label={t.removeLevel(level.label || t.level(n + 1))}
                        className="hover:bg-soft grid size-11 place-items-center rounded-full disabled:opacity-30"
                        onClick={() => setLevels(removeAt(levels, n))}
                      >
                        <X aria-hidden="true" className="size-5" />
                      </button>
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-2">
                    {levels.length < 6 && (
                      <Button
                        look="plain"
                        onClick={() => setLevels([...levels, { label: '', points: 0 }])}
                      >
                        {t.addLevel}
                      </Button>
                    )}
                    <Button look="plain" onClick={() => set(name)}>
                      {t.noLevels}
                    </Button>
                  </div>
                </fieldset>
              )}
            </>
          );
        }}
      </Rows>
      {value.length === 0 && (
        <div
          role="group"
          aria-label={t.exampleRubrics}
          className="flex flex-wrap items-center gap-2"
        >
          <span className="font-semibold">{t.exampleRubrics}</span>
          {exampleRubrics.map((r) => (
            <Button key={r.name} look="plain" className="px-4" onClick={() => onChange(r.criteria)}>
              {r.name}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
