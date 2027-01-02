import { Empty } from '../ui/Empty';
import { useContext, useState } from 'react';

import { texts as course } from '../courses/texts';
import { HowToButton } from '../institution/HowTo';
import { toolGuides } from '../institution/itemGuides';
import { numberOrEmpty, removeAt, replaceAt } from '../questions/kinds/define';
import { Rows } from '../questions/kinds/rows';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { More } from '../ui/More';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { SavePageContext, useSavePart } from '../ui/saving';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { AttendanceWeight } from './AttendanceWeight';
import { grading, type Scale, scales, type Weights as Settings } from './api';
import { texts } from './texts';
import { TemplateContext, useSay } from '../template';

const t = texts.weights;

/** La columna de asistencia, que no es un elemento del curso. */
export const ATTENDANCE = 'attendance';

/** Cuánto de la nota final vale cada una, como lo reparte el servidor cuando todas tienen nota. */
export function shareOf(value: Settings, id: string): number {
  const own = [
    ...value.items.filter((i) => !i.substitute),
    ...(value.attendance ? [{ id: ATTENDANCE, ...value.attendance }] : []),
  ].filter((i) => Number(i.weight) > 0);
  const item = own.find((i) => i.id === id);
  if (!item) return 0;
  const sum = (list: { weight: number | '' }[]) => list.reduce((n, x) => n + Number(x.weight), 0);
  if (value.mode === 'SINGLE') return (100 * Number(item.weight)) / sum(own);
  const used = value.groups.filter((g) => own.some((i) => i.group === g.id));
  const group = used.find((g) => g.id === item.group);
  if (!group || sum(used) === 0) return 0;
  const inside = own.filter((i) => i.group === group.id);
  return ((100 * Number(group.weight)) / sum(used)) * (Number(item.weight) / sum(inside));
}

export function Weights({ courseId, onSaved }: { courseId: string; onSaved: () => void }) {
  const { personal = false } = useContext(TemplateContext);
  const [loaded, error] = useLoad(
    (signal) => Promise.all([grading.weights(courseId, signal), scales.get(signal)]),
    courseId,
  );
  if (loaded === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;
  const [settings, { scales: list }] = loaded;
  // Por su cuenta un docente no pasa lista: sin evaluaciones no hay nada que pesar
  if (settings.items.length === 0 && personal) return <Empty>{t.empty}</Empty>;
  return <WeightsForm courseId={courseId} initial={settings} scaleList={list} onSaved={onSaved} />;
}

function WeightsForm({
  courseId,
  initial,
  scaleList,
  onSaved,
}: {
  courseId: string;
  initial: Settings;
  scaleList: Scale[];
  onSaved: () => void;
}) {
  const say = useSay();
  const { personal = false } = useContext(TemplateContext);
  // En los ajustes del curso se guarda con el botón de toda la pantalla
  const page = useContext(SavePageContext);
  const [value, setValue] = useState(
    () => page?.peek<{ value: Settings }>('weights').value ?? initial,
  );
  const part = useSavePart<{ value: Settings }>(
    page,
    'weights',
    async ({ value: next = initial }) => {
      setValue(await grading.saveWeights(courseId, next));
      onSaved();
    },
    { together: true },
  );
  const [affected, setAffected] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  const change = (next: Partial<Settings>) => {
    setValue({ ...value, ...next });
    part.change({ value: { ...value, ...next } });
    setAffected(null);
    setSaved(false);
  };
  const save = useSubmit(async () => {
    setValue(await grading.saveWeights(courseId, value));
    setSaved(true);
    onSaved();
  });
  const preview = useSubmit(async () => setAffected(await grading.preview(courseId, value)));
  const fields = { ...preview.fields, ...save.fields, ...part.fields };
  const message = save.message ?? preview.message ?? fields.items;
  const grouped = value.mode === 'GROUPED';
  const newGroup = (name = '') => ({
    id: crypto.randomUUID(),
    name,
    weight: 10 as const,
    drop_lowest: 0 as const,
  });

  return (
    <form
      className="grid gap-6"
      onSubmit={part.inPage ? (e) => e.preventDefault() : save.onSubmit}
      noValidate
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="text-muted">{say(t.detail)}</p>
        <HowToButton guide={toolGuides.weights} name={course.editor.views.weights} />
      </div>
      <Check
        checked={grouped}
        onChange={(e) => {
          if (!e.target.checked) {
            change({ mode: 'SINGLE' });
            return;
          }
          // Empieza con todas en un grupo: así nada queda fuera de la nota
          const groups = value.groups.length > 0 ? value.groups : [newGroup()];
          change({
            mode: 'GROUPED',
            groups,
            items: value.items.map((x) => ({ ...x, group: x.group ?? groups[0]?.id ?? null })),
            ...(value.attendance && {
              attendance: {
                ...value.attendance,
                group: value.attendance.group ?? groups[0]?.id ?? null,
              },
            }),
          });
        }}
      >
        {t.grouped}
      </Check>
      {grouped && (
        <Rows
          label={t.groups}
          error={fields.groups}
          count={value.groups.length}
          min={1}
          max={12}
          add={t.addGroup}
          onAdd={() => change({ groups: [...value.groups, newGroup()] })}
          onRemove={(i) =>
            change({
              groups: removeAt(value.groups, i),
              items: value.items.map((x) =>
                x.group === value.groups[i]?.id ? { ...x, group: null } : x,
              ),
              ...(value.attendance?.group === value.groups[i]?.id &&
                value.attendance && { attendance: { ...value.attendance, group: null } }),
            })
          }
        >
          {(i) => {
            const g = value.groups[i] ?? newGroup();
            const set = (next: Partial<typeof g>) =>
              change({ groups: replaceAt(value.groups, i, { ...g, ...next }) });
            return (
              <div className="grid items-start gap-3 sm:grid-cols-[1fr_6rem_9rem]">
                <Field
                  label={t.groupName}
                  value={g.name}
                  maxLength={80}
                  onChange={(e) => set({ name: e.target.value })}
                  error={fields[`groups.${String(i)}.name`]}
                />
                <Field
                  label={t.groupWeight}
                  type="number"
                  min={0}
                  step="any"
                  value={g.weight}
                  onChange={(e) => set({ weight: numberOrEmpty(e.target.value) })}
                  error={fields[`groups.${String(i)}.weight`]}
                />
                <Field
                  label={t.drop}
                  type="number"
                  min={0}
                  max={5}
                  value={g.drop_lowest}
                  onChange={(e) => set({ drop_lowest: numberOrEmpty(e.target.value) })}
                  error={fields[`groups.${String(i)}.drop_lowest`]}
                />
              </div>
            );
          }}
        </Rows>
      )}

      <fieldset className="grid gap-3">
        <legend className="mb-2 text-2xl font-bold">{t.items}</legend>
        {value.items.length === 0 && <Empty>{t.empty}</Empty>}
        <ul className="sheet divide-line divide-y">
          {value.items.map((item, i) => {
            const set = (next: Partial<typeof item>) =>
              change({ items: replaceAt(value.items, i, { ...item, ...next }) });
            const at = (name: string) => fields[`items.${String(i)}.${name}`];
            return (
              <li key={item.id} className="grid gap-3 py-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="min-w-0 text-lg font-semibold break-words">
                    {item.title}{' '}
                    <span className="text-muted ml-2 text-[0.9375rem] font-normal">
                      {texts.kinds[item.type]}
                    </span>
                  </p>
                  {!item.substitute && (
                    <p className="font-semibold tabular-nums">
                      {t.worth(Math.round(shareOf(value, item.id) * 10) / 10)}
                    </p>
                  )}
                </div>
                <div className="grid items-start gap-3 sm:grid-cols-2">
                  {!item.substitute && (
                    <Field
                      label={t.weight}
                      type="number"
                      min={0}
                      step="any"
                      value={item.weight}
                      onChange={(e) => set({ weight: numberOrEmpty(e.target.value) })}
                      error={at('weight')}
                    />
                  )}
                  {grouped && (
                    <Select
                      label={t.group}
                      options={{
                        '': t.noGroup,
                        ...Object.fromEntries(value.groups.map((g) => [g.id, g.name || t.group])),
                      }}
                      value={item.group ?? ''}
                      onChange={(e) => set({ group: e.target.value || null })}
                      error={at('group')}
                    />
                  )}
                  {item.substitute && value.substitute_rule === 'FIXED' && (
                    <Select
                      label={t.replaces}
                      options={{
                        '': texts.work.choose,
                        ...Object.fromEntries(
                          value.items
                            .filter((o) => o.id !== item.id && !o.substitute)
                            .map((o) => [o.id, o.title]),
                        ),
                      }}
                      value={item.replaces ?? ''}
                      onChange={(e) => set({ replaces: e.target.value || null })}
                      error={at('replaces')}
                    />
                  )}
                </div>
                <Check
                  checked={item.substitute}
                  onChange={(e) =>
                    set({ substitute: e.target.checked, weight: e.target.checked ? 0 : 10 })
                  }
                >
                  {t.substitute}
                </Check>
              </li>
            );
          })}
        </ul>
      </fieldset>

      {!personal && (
        <AttendanceWeight
          value={value.attendance ?? null}
          groups={grouped ? value.groups : null}
          share={shareOf(value, ATTENDANCE)}
          errors={fields}
          onChange={(attendance) => change({ attendance })}
        />
      )}

      <More
        used={initial.scale_id !== null || initial.round || initial.pending !== 'EXCLUDE'}
        wrong={fields.scale_id !== undefined}
      >
        <Select
          label={t.pending}
          options={t.pendings}
          value={value.pending}
          onChange={(e) => change({ pending: e.target.value as Settings['pending'] })}
        />
        <Select
          label={t.scale}
          options={{
            '': t.ofInstitution(scaleList.find((s) => s.default)?.name ?? ''),
            ...Object.fromEntries(scaleList.map((s) => [s.id, s.name])),
          }}
          value={value.scale_id ?? ''}
          onChange={(e) => change({ scale_id: e.target.value || null })}
          error={fields.scale_id}
        />
        {value.can_set_substitute && (
          <Select
            label={t.rule}
            options={t.rules}
            value={value.substitute_rule}
            onChange={(e) =>
              change({ substitute_rule: e.target.value as Settings['substitute_rule'] })
            }
          />
        )}
        <Check checked={value.round} onChange={(e) => change({ round: e.target.checked })}>
          {t.round}
        </Check>
      </More>

      {message && <Notice>{message}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        {!part.inPage && (
          <Button type="submit" disabled={save.busy}>
            {texts.save}
          </Button>
        )}
        <Button look="plain" onClick={preview.run} disabled={preview.busy}>
          {say(t.preview)}
        </Button>
      </div>
      <p role="status" className="font-semibold empty:hidden">
        {saved ? t.saved : affected !== null && say(t.affected(affected))}
      </p>
    </form>
  );
}
