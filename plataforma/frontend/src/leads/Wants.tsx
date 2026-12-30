import { useState } from 'react';

import { useMay } from '../permissions';
import { Field } from '../ui/Field';
import { Select } from '../ui/Select';
import type { CrmSetup } from './api';
import { NewCourse } from './NewCourse';
import { texts } from './texts';

const t = texts.wants;
const OTHER = 'otro';

export interface Wanted {
  /** El curso o el paquete. Vacío: ninguno, o algo que todavía no se ofrece. */
  product: string;
  interest: string;
}

/** Qué le interesa: uno de los cursos o paquetes que hay, u «Otro», que se escribe. */
export function Wants({
  setup,
  value,
  error,
  onChange,
}: {
  setup: CrmSetup | null;
  value: Wanted & { other?: boolean };
  error?: string | undefined;
  onChange: (next: Wanted & { other: boolean }) => void;
}) {
  const mayCreate = useMay('courses.create');
  const [creating, setCreating] = useState(false);
  /** Los que se crearon aquí: la lista ya estaba cargada. */
  const [made, setMade] = useState<{ id: string; title: string; bundle: boolean }[]>([]);
  const products = [...(setup?.products ?? []), ...made];
  const other = value.other ?? (value.product === '' && value.interest !== '');
  return (
    <div className="grid content-start gap-3">
      <Select
        label={t.label}
        value={other ? OTHER : value.product}
        options={{
          '': t.none,
          ...Object.fromEntries(
            products.map((p) => [p.id, p.bundle ? t.bundle(p.title) : p.title]),
          ),
          [OTHER]: t.other,
        }}
        error={other ? undefined : error}
        onChange={(e) =>
          onChange(
            e.target.value === OTHER
              ? { product: '', interest: '', other: true }
              : { product: e.target.value, interest: '', other: false },
          )
        }
      />
      {other && (
        <Field
          label={t.what}
          hint={t.whatHint}
          maxLength={160}
          value={value.interest}
          error={error}
          onChange={(e) => onChange({ product: '', interest: e.target.value, other: true })}
        />
      )}
      {mayCreate && (
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="text-brand-ink min-h-11 justify-self-start font-semibold underline"
        >
          {t.create}
        </button>
      )}
      {creating && (
        <NewCourse
          start={other ? value.interest : ''}
          onMade={(course) => {
            setMade((now) => [...now, { ...course, bundle: false }]);
            onChange({ product: course.id, interest: '', other: false });
            setCreating(false);
          }}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  );
}
