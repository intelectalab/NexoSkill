import { useState } from 'react';

import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type ChoiceState, read, roomOf, send } from './api';
import { card, Tag } from './common';
import { texts } from './texts';
import { useSay } from '../template';

const t = texts.choice;

export function Bar({ part, total }: { part: number; total: number }) {
  return (
    <span aria-hidden="true" className="bg-soft block h-2.5 w-full overflow-hidden rounded-full">
      <span
        className="bg-brand block h-full"
        style={{ width: `${String(total === 0 ? 0 : (100 * part) / total)}%` }}
      />
    </span>
  );
}

/** Con `sample` no pide nada: es la vista previa de un formulario. */
export function Choice({
  courseId,
  itemId,
  sample,
}: {
  courseId: string;
  itemId: string;
  sample?: ChoiceState;
}) {
  const say = useSay();
  const room = roomOf('choice', courseId, itemId);
  const [shown, error, setShown] = useLoad(
    (signal) => (sample ? Promise.resolve(sample) : read<ChoiceState>(room, signal)),
    room,
  );
  const [picked, setPicked] = useState<string | null>(null);
  const form = useSubmit(async () => {
    try {
      setShown(await send<ChoiceState>('PUT', room, { option_id: picked ?? shown?.mine }));
      setPicked(null);
    } catch (e) {
      // Pudo llenarse mientras elegía: se ve cuál sigue libre
      await read<ChoiceState>(room).then(setShown, () => undefined);
      throw e;
    }
  });
  if (shown === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;

  const chosen = picked ?? shown.mine;
  const fixed = shown.change === false && shown.mine !== null;
  const total = shown.options.reduce((sum, o) => sum + (o.votes ?? 0), 0);
  const counted = shown.options.some((o) => o.votes !== null);

  return (
    <form className={card} noValidate onSubmit={form.onSubmit}>
      <div className="text-lg">
        <RichText text={shown.text} />
      </div>
      {!shown.open && !shown.staff && <p className="font-semibold">{texts.closed}</p>}
      <ul className="grid gap-3">
        {shown.options.map((o) => {
          const taken = o.full && o.id !== shown.mine;
          return (
            <li key={o.id}>
              <label
                className={`grid gap-2 rounded-xl border-2 px-4 py-3 ${chosen === o.id ? 'border-brand-ink' : 'border-line'} ${shown.open && !taken && !fixed ? 'hover:border-brand-ink cursor-pointer' : ''}`}
              >
                <span className="flex min-h-8 items-center gap-3">
                  {!shown.staff && (
                    <input
                      type="radio"
                      name="option"
                      value={o.id}
                      checked={chosen === o.id}
                      disabled={!shown.open || taken || form.busy || fixed}
                      onChange={() => setPicked(o.id)}
                      className="accent-brand size-6 shrink-0"
                    />
                  )}
                  <span className="min-w-0 flex-1 font-semibold break-words">{o.label}</span>
                  {o.id === shown.mine && <Tag>{t.mine}</Tag>}
                  {o.full && <Tag warn>{t.full}</Tag>}
                </span>
                {o.capacity !== null && (
                  <span className="text-muted text-[0.9375rem]">{t.places(o.capacity)}</span>
                )}
                {o.votes !== null && (
                  <>
                    <span className="tabular-nums">{t.votes(o.votes)}</span>
                    <Bar part={o.votes} total={total} />
                  </>
                )}
              </label>
              {o.voters && o.voters.length > 0 && (
                <details className="px-4 pt-1">
                  <summary className="min-h-11 cursor-pointer py-2 font-semibold">
                    {t.who}: {o.label}
                  </summary>
                  <ul className="list-disc pl-6">
                    {o.voters.map((name, i) => (
                      <li key={i}>{name}</li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          );
        })}
      </ul>
      {counted && <p className="text-muted">{t.total(total)}</p>}
      {!shown.staff && !counted && <p className="text-muted">{say(t.shows[shown.results])}</p>}
      {form.message && <Notice>{form.message}</Notice>}
      <p
        role="status"
        className={shown.mine && picked === null ? 'text-ok font-semibold' : 'sr-only'}
      >
        {shown.mine && picked === null
          ? !shown.open
            ? t.savedClosed
            : fixed
              ? t.savedFixed
              : t.saved
          : ''}
      </p>
      {shown.open && shown.change === false && shown.mine === null && (
        <p className="text-muted">{t.fixed}</p>
      )}
      {shown.open && !fixed && (
        <Button
          type="submit"
          className="justify-self-start"
          disabled={form.busy || picked === null || picked === shown.mine}
          reason={
            picked === null
              ? 'Elige una opción.'
              : picked === shown.mine
                ? 'Es la que ya elegiste: marca otra para cambiarla.'
                : null
          }
        >
          {shown.mine ? t.change : t.vote}
        </Button>
      )}
    </form>
  );
}
