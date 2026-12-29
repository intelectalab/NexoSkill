import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { useSay } from '../template';
import type { Level } from '../theme/palette';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { courses, type Draft } from './api';
import { texts } from './texts';
import { allowedIn } from './world';

const t = texts.bring;
const MOST = 50;

/** «Traer de otro curso»: se elige el curso y, de cada sección, qué viene. */
export function BringDialog({
  course,
  section,
  level,
  onBrought,
  onClose,
}: {
  course: Draft;
  section: { id: string; title: string };
  level: Level;
  onBrought: (draft: Draft) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [from, setFrom] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [list, listError] = useLoad((signal) => courses.list('', signal), 'otros');
  const others = list?.filter((c) => c.id !== course.id) ?? null;
  const form = useSubmit(async () =>
    onBrought(await courses.bring(course.id, from, section.id, chosen)),
  );
  return (
    <Dialog title={t.title(section.title)} wide onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        <p className="text-muted">{say(t.detail)}</p>
        {form.message && <Notice>{form.message}</Notice>}
        <Loaded value={others} error={listError}>
          {(shown) =>
            shown.length === 0 ? (
              <Empty>{t.none}</Empty>
            ) : (
              <Select
                label={t.course}
                value={from}
                options={{ '': t.choose, ...Object.fromEntries(shown.map((c) => [c.id, c.title])) }}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setChosen([]);
                }}
              />
            )
          }
        </Loaded>
        {from !== '' && (
          <Choices key={from} from={from} level={level} chosen={chosen} onChange={setChosen} />
        )}
        <p role="status" className={chosen.length > MOST ? 'text-bad font-semibold' : 'sr-only'}>
          {chosen.length > MOST && t.tooMany}
        </p>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy || chosen.length === 0 || chosen.length > MOST}>
            {t.action(chosen.length)}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}

function Choices({
  from,
  level,
  chosen,
  onChange,
}: {
  from: string;
  level: Level;
  chosen: string[];
  onChange: (ids: string[]) => void;
}) {
  const [draft, error] = useLoad((signal) => courses.get(from, signal), from);
  return (
    <Loaded value={draft} error={error}>
      {(shown) => {
        const sections = shown.sections
          .map((s) => ({
            ...s,
            items: s.items.filter((i) => i.type !== 'CERTIFICATE' && allowedIn(level, i.type)),
          }))
          .filter((s) => s.items.length > 0);
        if (sections.length === 0) return <Empty>{t.empty}</Empty>;
        return (
          <div className="grid gap-4">
            {sections.map((s) => {
              const ids = s.items.map((i) => i.id);
              const rest = chosen.filter((id) => !ids.includes(id));
              return (
                <fieldset key={s.id} className="border-line grid gap-1 rounded-xl border px-4 py-3">
                  <legend className="sr-only">{s.title}</legend>
                  <Check
                    checked={ids.every((id) => chosen.includes(id))}
                    onChange={(e) => onChange(e.target.checked ? [...rest, ...ids] : rest)}
                  >
                    <strong>{t.whole(s.title)}</strong>
                  </Check>
                  <div className="grid gap-1 pl-6">
                    {s.items.map((i) => (
                      <Check
                        key={i.id}
                        checked={chosen.includes(i.id)}
                        onChange={(e) =>
                          onChange(
                            e.target.checked
                              ? [...chosen, i.id]
                              : chosen.filter((id) => id !== i.id),
                          )
                        }
                      >
                        {i.title}{' '}
                        <span className="text-muted text-[0.9375rem]">
                          {texts.types[i.type][0]}
                        </span>
                      </Check>
                    ))}
                  </div>
                </fieldset>
              );
            })}
            <p className="text-muted">{t.dates}</p>
          </div>
        );
      }}
    </Loaded>
  );
}
