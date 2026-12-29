import { useState } from 'react';

import { Button } from '../../ui/Button';
import { Cancel } from '../../ui/Cancel';
import { Dialog } from '../../ui/Dialog';
import { Notice } from '../../ui/Notice';
import { useSubmit } from '../../ui/useSubmit';
import { courses, type Draft } from '../api';
import { conditionTexts as t } from '../conditionTexts';
import { ConditionFields } from './ConditionFields';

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
  const [value, setValue] = useState(section.conditions ?? null);
  const form = useSubmit(async () => {
    onSaved(await courses.setConditions(section.id, value));
  });
  return (
    <Dialog title={t.ofSection(section.title)} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <p className="text-muted">{t.sectionDetail}</p>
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
