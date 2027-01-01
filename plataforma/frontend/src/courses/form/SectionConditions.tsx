import { useState } from 'react';

import { Button } from '../../ui/Button';
import { Cancel } from '../../ui/Cancel';
import { Dialog } from '../../ui/Dialog';
import { Notice } from '../../ui/Notice';
import { useSubmit } from '../../ui/useSubmit';
import { courses, type Draft } from '../api';
import { conditionTexts as t } from '../conditionTexts';
import { ConditionFields } from './ConditionFields';
import { type PayChoice, PaymentKey } from './PaymentKey';
import { useSay } from '../../template';

/** Lo que se tiene que cumplir para que se abra una sección entera. */
export function SectionConditions({
  course,
  section,
  onSaved,
  onClose,
}: {
  course: Draft;
  section: Draft['sections'][number];
  onSaved: (draft: Draft) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [value, setValue] = useState(section.conditions ?? null);
  const key = course.keys?.modules[section.id];
  const [pay, setPay] = useState<PayChoice>({ part: key?.part ?? null, free: key?.free ?? false });
  const form = useSubmit(async () => {
    const paysOther = key && pay.part !== null && (pay.part !== key.part || pay.free !== key.free);
    const draft = paysOther
      ? await courses.setPayment(section.id, { part: pay.part ?? 0, free: pay.free })
      : null;
    onSaved(
      draft !== null && value === (section.conditions ?? null)
        ? draft
        : await courses.setConditions(section.id, value),
    );
  });
  return (
    <Dialog title={t.ofSection(section.title)} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <p className="text-muted">{say(t.sectionDetail)}</p>
        {course.keys && (
          <PaymentKey
            keys={course.keys}
            id={section.id}
            value={pay}
            error={form.fields.part}
            onChange={setPay}
          />
        )}
        <ConditionFields
          course={course}
          without={section.items.map((i) => i.id)}
          value={value}
          onChange={setValue}
          errors={form.fields}
          prefix="conditions"
        />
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
