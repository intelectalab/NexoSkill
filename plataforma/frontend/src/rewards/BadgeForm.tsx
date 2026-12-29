import { Cancel } from '../ui/Cancel';
import { useState } from 'react';

import { numberOrEmpty } from '../questions/kinds/define';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useSubmit } from '../ui/useSubmit';
import { type Badge, type Look, type Managed, rewards, type Rule } from './api';
import { MedalPicker } from './Medal';
import { texts } from './texts';

const t = texts.form;

export function BadgeForm({
  data,
  badge,
  onSaved,
  onClose,
}: {
  data: Managed;
  badge: Badge | null;
  onSaved: (next: Managed) => void;
  onClose: () => void;
}) {
  // Un docente crea las de sus cursos; las de toda la institución, el administrador
  const places = { ...(data.admin && { '': texts.manage.everywhere }), ...data.courses };
  const [look, setLook] = useState<Look>(badge ?? { name: '', drawing: 'medal', color: 1 });
  const [description, setDescription] = useState(badge?.description ?? '');
  const [course, setCourse] = useState(
    badge ? (badge.course_id ?? '') : (Object.keys(places)[0] ?? ''),
  );
  const [rule, setRule] = useState<Rule>(badge?.rule ?? (data.admin ? 'LEVELS' : 'TASKS'));
  const [goal, setGoal] = useState<number | ''>(badge?.goal ?? 5);
  const [active, setActive] = useState(badge?.active ?? true);
  // Un curso se termina una vez: no hay cuántos que elegir
  const once = rule === 'COURSES' && course !== '';
  // Lo que se domina al practicar no es de un curso
  const rules = Object.fromEntries(
    Object.entries(t.rules).filter(([key]) => course === '' || key !== 'LEVELS'),
  );
  const form = useSubmit(async () => {
    onSaved(
      await rewards.saveBadge(badge?.id ?? null, {
        name: look.name,
        drawing: look.drawing,
        color: look.color,
        description,
        rule,
        goal: once ? 1 : goal === '' ? null : goal,
        course_id: course || null,
        active,
      }),
    );
  });

  return (
    <Dialog wide title={badge?.name ?? texts.manage.createBadge} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        <Field
          label={t.name}
          value={look.name}
          maxLength={40}
          onChange={(x) => setLook({ ...look, name: x.target.value })}
          error={form.fields.name}
        />
        <Field
          label={t.description}
          value={description}
          maxLength={160}
          onChange={(x) => setDescription(x.target.value)}
          error={form.fields.description}
        />
        <Select
          label={t.where}
          options={places}
          value={course}
          onChange={(x) => {
            setCourse(x.target.value);
            if (x.target.value !== '' && rule === 'LEVELS') setRule('TASKS');
          }}
          error={form.fields.course_id}
        />
        <div className="grid items-start gap-5 sm:grid-cols-2">
          <Select
            label={t.rule}
            options={rules}
            value={rule}
            onChange={(x) => {
              const next = x.target.value as Rule;
              if ((next === 'GRADE') !== (rule === 'GRADE')) setGoal(next === 'GRADE' ? 90 : 5);
              setRule(next);
            }}
            error={form.fields.rule}
          />
          {!once && (
            <Field
              label={rule === 'GRADE' ? t.grade : t.amount}
              type="number"
              min={1}
              max={rule === 'GRADE' ? 100 : 1000}
              value={goal}
              onChange={(x) => setGoal(numberOrEmpty(x.target.value))}
              error={form.fields.goal}
            />
          )}
        </div>
        <MedalPicker look={look} onChange={(next) => setLook({ ...look, ...next })} />
        <Check checked={active} onChange={(x) => setActive(x.target.checked)}>
          {t.active}
        </Check>
        {form.message && <Notice>{form.message}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.save}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
