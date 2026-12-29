import { useState } from 'react';

import { Button } from '../../ui/Button';
import { Cancel } from '../../ui/Cancel';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { useSubmit } from '../../ui/useSubmit';
import { courses, type Participant } from '../api';
import { peopleTexts as t } from './texts';

export interface Period {
  starts_on: string;
  ends_on: string;
}

export function PeriodFields({
  value,
  onChange,
  errors,
}: {
  value: Period;
  onChange: (next: Period) => void;
  errors: Record<string, string>;
}) {
  return (
    <div className="grid gap-1">
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field
          label={t.starts}
          type="date"
          value={value.starts_on}
          onChange={(e) => onChange({ ...value, starts_on: e.target.value })}
          error={errors.starts_on}
        />
        <Field
          label={t.ends}
          type="date"
          value={value.ends_on}
          onChange={(e) => onChange({ ...value, ends_on: e.target.value })}
          error={errors.ends_on}
        />
      </div>
      <p className="text-muted">{t.datesHint}</p>
    </div>
  );
}

/** Desde cuándo y hasta cuándo entra una persona. */
export function DatesDialog({
  courseId,
  name,
  student,
  onSaved,
  onClose,
}: {
  courseId: string;
  name: string;
  student: Participant;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [period, setPeriod] = useState<Period>({
    starts_on: student.starts_on ?? '',
    ends_on: student.ends_on ?? '',
  });
  const form = useSubmit(async () => {
    await courses.setDates(courseId, student.id, {
      starts_on: period.starts_on || null,
      ends_on: period.ends_on || null,
    });
    onSaved();
  });
  return (
    <Dialog title={t.datesTitle(name)} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {(form.message ?? form.fields.seats) && (
          <Notice>{form.message ?? form.fields.seats}</Notice>
        )}
        <PeriodFields value={period} onChange={setPeriod} errors={form.fields} />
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
