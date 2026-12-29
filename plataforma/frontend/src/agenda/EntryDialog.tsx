import { Check, ExternalLink } from 'lucide-react';
import { useState } from 'react';

import { fromLocal, plainDay, toLocal, when } from '../dates';
import { navigate } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { useSubmit } from '../ui/useSubmit';
import { agenda, type Entry } from './api';
import { dayKey } from './days';
import { paint } from './look';
import { texts } from './texts';

const t = texts.entry;
const c = texts.calendar;

/** Qué es, y lo que se puede hacer con eso: abrirlo, moverlo, duplicarlo o quitarlo. */
export function EntryDialog({
  entry: e,
  onEdit,
  onDuplicate,
  onMove,
  onChanged,
  onClose,
}: {
  entry: Entry;
  onEdit: () => void;
  onDuplicate: () => void;
  onMove: (at: string) => void;
  onChanged: () => void;
  onClose: () => void;
}) {
  const [part, setPart] = useState<'move' | 'remove' | null>(null);
  const [at, setAt] = useState(toLocal(e.at));
  const say = useSay();
  const quit = async (following: boolean) => {
    await agenda.remove(e.event?.id ?? '', following);
    onChanged();
  };
  const one = useSubmit(() => quit(false));
  const rest = useSubmit(() => quit(true));
  const problem = one.message ?? rest.message;
  const busy = one.busy || rest.busy;
  const own = e.event?.editable === true && e.movable;
  return (
    <Dialog title={e.title} onClose={onClose}>
      <div className="grid gap-5">
        <div className="grid justify-items-start gap-1">
          <span
            className={`text-ink rounded-md px-2 py-1 text-[0.9375rem] font-semibold ${paint[e.group]}`}
          >
            {c.kinds[e.kind]}
          </span>
          <p className="text-lg first-letter:uppercase">
            {e.all_day || e.minutes !== null ? plainDay(dayKey(new Date(e.at))) : when(e.at)}
            {e.minutes !== null && `, ${c.lasts(e.at, e.minutes)}`}
          </p>
          {e.course && <p className="text-muted">{e.course.title}</p>}
          {e.event && e.event.audience !== 'COURSE' && (
            <p className="text-muted">
              {e.event.audience === 'PERSONAL' ? c.onlyMe : say(c.who[e.event.audience])}
            </p>
          )}
          {e.draft && (
            <p className="text-warn font-semibold">
              {say(e.type === 'MOCK' ? t.draftMock : t.draft)}
            </p>
          )}
          {e.cancelled && <p className="text-warn font-semibold">{c.cancelled}</p>}
          {e.done && (
            <p className="text-ok flex items-center gap-1 font-semibold">
              <Check aria-hidden="true" className="size-4" /> {c.done}
            </p>
          )}
          {e.url && (
            <a
              href={e.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand-ink inline-flex min-h-11 items-center gap-1 font-semibold"
            >
              {c.link} <ExternalLink aria-hidden="true" className="size-4" />
            </a>
          )}
        </div>
        {e.note && <RichText text={e.note} />}
        {problem && <Notice>{problem}</Notice>}
        {part === 'move' && (
          <form
            className="grid gap-3"
            onSubmit={(ev) => {
              ev.preventDefault();
              const next = fromLocal(at);
              if (next !== null) onMove(next);
            }}
          >
            <Field
              label={t.moveTo}
              type="datetime-local"
              value={at}
              required
              onChange={(ev) => setAt(ev.target.value)}
            />
            <Button type="submit" className="justify-self-start">
              {t.save}
            </Button>
          </form>
        )}
        {part === 'remove' && (
          <div className="grid gap-3">
            <p>{t.removeDetail}</p>
            <div className="flex flex-wrap gap-3">
              <Button disabled={busy} onClick={one.run}>
                {e.event?.series ? t.onlyThis : t.remove}
              </Button>
              {e.event?.series && (
                <Button look="plain" disabled={busy} onClick={rest.run}>
                  {t.following}
                </Button>
              )}
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          {e.path !== null && part === null && (
            <Button
              onClick={() => {
                onClose();
                navigate(e.path ?? '/');
              }}
            >
              {t.open}
            </Button>
          )}
          {part === null && own && (
            <Button look="plain" onClick={onEdit}>
              {t.edit}
            </Button>
          )}
          {part === null && e.movable && (
            <Button look="plain" onClick={() => setPart('move')}>
              {t.move}
            </Button>
          )}
          {part === null && own && (
            <>
              <Button look="plain" onClick={onDuplicate}>
                {t.duplicate}
              </Button>
              <Button look="plain" onClick={() => setPart('remove')}>
                {t.remove}
              </Button>
            </>
          )}
          {part !== null && (
            <Button look="plain" onClick={() => setPart(null)}>
              {t.cancel}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
