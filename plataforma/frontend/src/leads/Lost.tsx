import { useState } from 'react';

import { Field } from '../ui/Field';
import { useSubmit } from '../ui/useSubmit';
import { Form } from './Form';
import { texts as t } from './texts';

/** Perder a alguien pide el motivo: así se sabe qué mejorar. */
export function Lost({
  hint,
  onSave,
  onClose,
}: {
  hint: string;
  onSave: (reason: string) => Promise<void>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const form = useSubmit(() => onSave(reason));
  return (
    <Form title={t.lost.title} action={t.lost.save} form={form} onClose={onClose}>
      <Field
        label={t.lost.label}
        hint={hint}
        maxLength={200}
        value={reason}
        autoFocus
        onChange={(e) => setReason(e.target.value)}
        error={form.fields.lost_reason}
      />
    </Form>
  );
}
