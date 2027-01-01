import { useContext, useState } from 'react';

import { fromLocal } from '../../dates';
import { useMay } from '../../permissions';
import { useSay } from '../../template';
import { Button } from '../../ui/Button';
import { Cancel } from '../../ui/Cancel';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { SavePageContext, useSavePart } from '../../ui/saving';
import { Switch } from '../../ui/Switch';
import { useSubmit } from '../../ui/useSubmit';
import { courses, type Draft } from '../api';
import { texts as common } from '../texts';
import { texts } from './texts';

const t = texts.visible;

/** «Visible para los estudiantes»: en los ajustes espera a «Guardar cambios»; fuera de ahí rige apenas se toca. Oculto conserva a sus alumnos, sus notas y su avance. */
export function Visible({
  course,
  onSaved,
  brief = false,
}: {
  course: Draft;
  onSaved: (next: Draft) => void;
  /** Solo el interruptor, sin poner una fecha. */
  brief?: boolean;
}) {
  const say = useSay();
  const may = useMay('courses.publish');
  const [dating, setDating] = useState(false);
  const seen = course.version !== null;
  // Va al final: lo demás ya quedó guardado cuando lo ven los alumnos
  const part = useSavePart<{ on: boolean }>(
    useContext(SavePageContext),
    'visible',
    async ({ on = seen }) => onSaved(await courses.visible(course.id, on)),
    { together: true, last: true },
  );
  const on = part.pending.on ?? seen;
  const change = useSubmit(async () => onSaved(await courses.visible(course.id, !on)));
  const turn = (next: boolean) =>
    part.inPage ? part.change({ on: next }, { on: seen }) : change.run();
  const cancel = useSubmit(async () => onSaved(await courses.schedule(course.id, null)));
  const problem = part.fields.publish ?? change.fields.publish ?? change.message ?? cancel.message;
  if (course.archived) return <p className="text-muted">{say(t.archived)}</p>;
  if (!may) return <p className="text-muted">{say(on ? t.on : t.waits)}</p>;
  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        <Switch label={say(t.label)} on={on} onChange={turn} />
        {!on && !brief && !course.publish_at && (
          <Button look="plain" onClick={() => setDating(true)}>
            {t.program}
          </Button>
        )}
      </div>
      {!brief && <p className="text-muted">{say(on ? t.onHint : t.offHint)}</p>}
      {!on && course.publish_at && (
        <p className="flex flex-wrap items-center gap-3">
          <span className="font-semibold">{t.programmed(course.publish_at)}</span>
          <Button look="plain" disabled={cancel.busy} onClick={cancel.run}>
            {t.unprogram}
          </Button>
        </p>
      )}
      {problem && <Notice>{problem}</Notice>}
      {dating && (
        <Program
          course={course}
          onSaved={(next) => {
            onSaved(next);
            setDating(false);
          }}
          onClose={() => setDating(false)}
        />
      )}
    </div>
  );
}

function Program({
  course,
  onSaved,
  onClose,
}: {
  course: Draft;
  onSaved: (next: Draft) => void;
  onClose: () => void;
}) {
  const [at, setAt] = useState('');
  const form = useSubmit(async () => onSaved(await courses.schedule(course.id, fromLocal(at))));
  return (
    <Dialog title={t.program} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.programAt}
          type="datetime-local"
          value={at}
          onChange={(e) => setAt(e.target.value)}
          error={form.fields.publish_at ?? form.fields.at}
        />
        <div className="flex flex-wrap gap-3">
          <Button
            type="submit"
            disabled={form.busy || at === ''}
            reason={at === '' && 'Falta elegir el día y la hora.'}
          >
            {t.save}
          </Button>
          <Cancel onClose={onClose}>{common.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
