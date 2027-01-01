import { useState } from 'react';
import { createPortal } from 'react-dom';

import { courses } from '../courses/api';
import { useCode } from '../courses/setup/code';
import { CodeField } from '../courses/setup/CodeField';
import { Field } from '../ui/Field';
import { useSubmit } from '../ui/useSubmit';
import { Form } from './Form';
import { texts } from './texts';

const t = texts.wants;

/** Un curso oculto, solo con su nombre, sin salir de la ficha del interesado. */
export function NewCourse({
  start,
  onMade,
  onClose,
}: {
  start: string;
  onMade: (course: { id: string; title: string }) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(start);
  const code = useCode(title);
  const form = useSubmit(async () => {
    const { id } = await courses.create({ title, short_name: code.value.trim() });
    onMade({ id, title: title.trim() });
  });
  // Fuera del formulario que lo abre: un formulario no puede ir dentro de otro
  return createPortal(
    <Form title={t.create} action={t.create} form={form} onClose={onClose}>
      <Field
        label={t.courseName}
        hint={t.courseHint}
        maxLength={160}
        autoFocus
        value={title}
        error={form.fields.title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <CodeField code={code} error={form.fields.short_name} />
    </Form>,
    document.body,
  );
}
