import { useState } from 'react';

import type { Person } from '../courses/api';
import { PersonPicker } from '../courses/PersonPicker';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type SaleOrder, sales } from './api';
import { methods, texts as t } from './texts';

/** Una venta que se cobró fuera de la plataforma. */
export function Register({
  onDone,
  onClose,
}: {
  onDone: (order: SaleOrder) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [offers, error] = useLoad(sales.offers, 'offers');
  const [buyer, setBuyer] = useState<Person | null>(null);
  const [draft, setDraft] = useState({ course_id: '', amount: '', method: '', reference: '' });
  const form = useSubmit(async () =>
    onDone(await sales.register({ ...draft, student_id: buyer?.id ?? '' })),
  );
  const change = (next: Partial<typeof draft>) => setDraft((now) => ({ ...now, ...next }));
  const problem = form.message ?? error;
  return (
    <Dialog title={t.register} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        <p>{say(t.registerDetail)}</p>
        {problem && <Notice>{problem}</Notice>}
        {buyer ? (
          <div className="grid gap-1">
            <span className="font-semibold">{t.buyer}</span>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 break-words">
                {buyer.first_name} {buyer.last_name}
              </span>
              <Button look="plain" onClick={() => setBuyer(null)}>
                {t.change}
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-1">
            <PersonPicker
              role="STUDENT"
              label={t.buyer}
              exclude={[]}
              action={t.pick}
              onPick={setBuyer}
            />
            {form.fields.student_id && (
              <p role="alert" className="text-bad font-semibold">
                {form.fields.student_id}
              </p>
            )}
          </div>
        )}
        <Select
          label={say(t.course)}
          options={{
            '': say(t.chooseCourse),
            ...Object.fromEntries((offers?.data ?? []).map((c) => [c.id, c.title])),
          }}
          value={draft.course_id}
          error={form.fields.course_id}
          onChange={(e) => {
            const price = offers?.data.find((c) => c.id === e.target.value)?.price;
            change({ course_id: e.target.value, ...(price ? { amount: price } : {}) });
          }}
        />
        <Field
          label={t.amount}
          inputMode="decimal"
          value={draft.amount}
          maxLength={8}
          error={form.fields.amount}
          onChange={(e) => change({ amount: e.target.value })}
        />
        <Select
          label={t.method}
          options={{ '': t.chooseMethod, ...methods }}
          value={draft.method}
          error={form.fields.method}
          onChange={(e) => change({ method: e.target.value })}
        />
        <Field
          label={t.reference}
          value={draft.reference}
          maxLength={40}
          autoComplete="off"
          error={form.fields.reference}
          onChange={(e) => change({ reference: e.target.value })}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.registerYes}
          </Button>
          <Button look="plain" onClick={onClose}>
            {t.cancel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
