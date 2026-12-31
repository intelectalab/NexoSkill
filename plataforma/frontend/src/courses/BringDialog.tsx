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
import { type CourseSummary, courses, type Draft } from './api';
import { CourseFinder } from './CourseFinder';
import { texts } from './texts';
import { allowedIn } from './world';

const t = texts.bring;
const MOST = 50;

/** Lo elegido de una sección del otro curso. `to`: el módulo donde queda; vacío, uno nuevo con su nombre. */
interface Taken {
  id: string;
  title: string;
  items: string[];
  to: string;
}

/** «Traer de otro curso»: se elige el curso y, de cada sección, qué viene. Desde los ajustes, también a qué módulo va. */
export function BringDialog({
  course,
  section,
  level,
  onBrought,
  onClose,
}: {
  course: Draft;
  /** A dónde va todo. Null: se elige para cada sección. */
  section: { id: string; title: string } | null;
  level: Level;
  onBrought: (draft: Draft) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [from, setFrom] = useState<CourseSummary | null>(null);
  const [taken, setTaken] = useState<Taken[]>([]);
  const count = taken.reduce((sum, s) => sum + s.items.length, 0);
  const form = useSubmit(async () => {
    if (!from) return;
    onBrought(
      await (section
        ? courses.bring(
            course.id,
            from.id,
            section.id,
            taken.flatMap((s) => s.items),
          )
        : courses.bringTo(
            course.id,
            from.id,
            taken.map((s) => ({ section_id: s.to || null, title: s.title, items: s.items })),
          )),
    );
  });
  const problem = form.message ?? Object.values(form.fields)[0];
  return (
    <Dialog title={section ? t.title(section.title) : say(t.anywhere)} wide onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        <p className="text-muted">{say(t.detail)}</p>
        {problem && <Notice>{problem}</Notice>}
        <CourseFinder
          label={say(t.course)}
          hint={t.choose}
          open
          except={course.id}
          value={from}
          onPick={(next) => {
            setFrom(next);
            setTaken([]);
          }}
          none={<Empty>{t.none}</Empty>}
        />
        {from && (
          <Choices
            key={from.id}
            from={from.id}
            level={level}
            to={section ? null : course.sections}
            taken={taken}
            onChange={setTaken}
          />
        )}
        <p role="status" className={count > MOST ? 'text-bad font-semibold' : 'sr-only'}>
          {count > MOST && t.tooMany}
        </p>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy || count === 0 || count > MOST}>
            {t.action(count)}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function Choices({
  from,
  level,
  to,
  taken,
  onChange,
}: {
  from: string;
  level: Level;
  /** Los módulos entre los que se elige a dónde va cada sección. Null: ya se sabe. */
  to: Draft['sections'] | null;
  taken: Taken[];
  onChange: (taken: Taken[]) => void;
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
              const mine = taken.find((x) => x.id === s.id);
              const chosen = mine?.items ?? [];
              const put = (next: Partial<Taken>) => {
                const now: Taken = {
                  id: s.id,
                  title: s.title,
                  items: [],
                  // El que se llama igual; si no hay, uno nuevo
                  to: to?.find((x) => sameName(x.title, s.title))?.id ?? '',
                  ...mine,
                  ...next,
                };
                // En el orden de aquel curso: así se crean los módulos nuevos
                onChange(
                  sections.flatMap((x) =>
                    x.id === s.id
                      ? now.items.length > 0
                        ? [now]
                        : []
                      : taken.filter((other) => other.id === x.id),
                  ),
                );
              };
              return (
                <fieldset key={s.id} className="border-line grid gap-1 rounded-xl border px-4 py-3">
                  <legend className="sr-only">{s.title}</legend>
                  <Check
                    checked={ids.every((id) => chosen.includes(id))}
                    onChange={(e) => put({ items: e.target.checked ? ids : [] })}
                  >
                    <strong>{t.whole(s.title)}</strong>
                  </Check>
                  <div className="grid gap-1 pl-6">
                    {s.items.map((i) => (
                      <Check
                        key={i.id}
                        checked={chosen.includes(i.id)}
                        onChange={(e) =>
                          put({
                            items: e.target.checked
                              ? [...chosen, i.id]
                              : chosen.filter((id) => id !== i.id),
                          })
                        }
                      >
                        {i.title}{' '}
                        <span className="text-muted text-[0.9375rem]">
                          {texts.types[i.type][0]}
                        </span>
                      </Check>
                    ))}
                  </div>
                  {to && mine && (
                    <Select
                      label={t.goes(s.title)}
                      options={{
                        '': t.fresh(s.title),
                        ...Object.fromEntries(to.map((x) => [x.id, x.title])),
                      }}
                      value={mine.to}
                      onChange={(e) => put({ to: e.target.value })}
                    />
                  )}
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
