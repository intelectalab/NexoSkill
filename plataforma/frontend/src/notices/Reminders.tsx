import { useContext, useState } from 'react';

import { asApiError } from '../http';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { SavePageContext, useSavePart } from '../ui/saving';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { reminders, type Reminders as Rules } from './mailsApi';
import { texts } from './mailsTexts';

const t = texts.reminders;

/** Cuándo se recuerda lo que está por cerrar, para toda la institución. */
export function Reminders() {
  const [rules, error] = useLoad((signal) => reminders.get(signal), 'reminders');
  return (
    <section className="border-line grid gap-4 border-t pt-6">
      <div className="grid gap-1">
        <h2 className="text-2xl font-bold">{t.title}</h2>
        <p className="text-muted">{t.detail}</p>
      </div>
      <Loaded value={rules} error={error}>
        {(value) => <Form rules={value} />}
      </Loaded>
    </section>
  );
}

function Form({ rules }: { rules: Rules }) {
  const say = useSay();
  const [v, setV] = useState(rules);
  const [saved, setSaved] = useState(false);
  const form = useSubmit(async () => {
    setV(await reminders.save(v));
    setSaved(true);
  });
  const set = (change: Partial<Rules>) => {
    setV({ ...v, ...change });
    setSaved(false);
  };
  const moments = Object.keys(t.hours).map(Number).reverse();
  return (
    <form onSubmit={form.onSubmit} className="grid justify-items-start gap-3">
      {(form.message ?? form.fields.hours) && <Notice>{form.fields.hours ?? form.message}</Notice>}
      <Check checked={v.due} onChange={(e) => set({ due: e.target.checked })}>
        {say(t.due)}
      </Check>
      {v.due && (
        <fieldset className="ml-9 grid gap-1">
          <legend className="font-semibold">{t.moments}</legend>
          <div className="flex flex-wrap gap-x-6">
            {moments.map((h) => (
              <Check
                key={h}
                checked={v.hours.includes(h)}
                onChange={(e) =>
                  set({
                    hours: e.target.checked ? [...v.hours, h] : v.hours.filter((x) => x !== h),
                  })
                }
              >
                {t.hours[h]}
              </Check>
            ))}
          </div>
          <p className="text-muted text-[0.9375rem]">{t.urgent}</p>
        </fieldset>
      )}
      <Check checked={v.path} onChange={(e) => set({ path: e.target.checked })}>
        {t.path}
      </Check>
      <Check checked={v.teacher} onChange={(e) => set({ teacher: e.target.checked })}>
        {say(t.teacher)}
      </Check>
      <Check checked={v.week} onChange={(e) => set({ week: e.target.checked })}>
        {say(t.week)}
      </Check>
      <div className="flex flex-wrap items-center gap-3 pt-2">
        <Button type="submit" disabled={form.busy}>
          {t.save}
        </Button>
        {saved && <p role="status">{t.saved}</p>}
      </div>
    </form>
  );
}

/** En los ajustes de un curso: se guarda con el botón de la pantalla. */
export function CourseReminders({ courseId }: { courseId: string }) {
  const say = useSay();
  const [value, , setValue] = useLoad((signal) => reminders.course(courseId, signal), courseId);
  const [error, setError] = useState<string | null>(null);
  const part = useSavePart<{ on: boolean }>(
    useContext(SavePageContext),
    'reminders',
    async ({ on = false }) => setValue(await reminders.turn(courseId, on)),
    { together: true },
  );
  // Si la institución los apagó, aquí no hay nada que decidir
  if (!value?.institution) return null;
  const turn = (on: boolean) => {
    if (part.inPage) return part.change({ on }, { on: value.on });
    setValue({ ...value, on });
    setError(null);
    reminders.turn(courseId, on).then(setValue, (e: unknown) => {
      setValue(value);
      setError(asApiError(e).message);
    });
  };
  return (
    <div className="grid gap-1">
      <Check checked={part.pending.on ?? value.on} onChange={(e) => turn(e.target.checked)}>
        {say(t.due)}
      </Check>
      <p className="text-muted">{t.detail}</p>
      {error && <Notice>{error}</Notice>}
    </div>
  );
}
