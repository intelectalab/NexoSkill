import { useState } from 'react';

import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Area, type AreaLevels, type ChildAreas, kinder } from './api';
import { Choice } from './Choice';
import { texts } from './texts';

const t = texts.assess;
export const areas = Object.keys(texts.areas) as Area[];

/** La pestaña «Avances por área» de un curso de kinder. */
export function Areas({ courseId }: { courseId: string }) {
  const [children, error, setChildren] = useLoad(
    (signal) => kinder.areas(courseId, signal),
    courseId,
  );
  const [open, setOpen] = useState<ChildAreas | null>(null);
  return (
    <div className="grid gap-5">
      <p>{t.detail}</p>
      <Loaded value={children} error={error}>
        {(all) =>
          all.length === 0 ? (
            <p className="text-muted text-lg">{t.empty}</p>
          ) : (
            <ul className="border-line bg-surface divide-line divide-y rounded-2xl border">
              {all.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="font-semibold break-words">{c.name}</p>
                    <p className="text-muted text-[15px]">
                      {t.done(Object.keys(c.levels).length)}
                      {c.comment && ` · ${t.commented}`}
                    </p>
                  </div>
                  <Button
                    look="plain"
                    aria-label={`${t.open}: ${c.name}`}
                    onClick={() => setOpen(c)}
                  >
                    {t.open}
                  </Button>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {open && (
        <Assess
          courseId={courseId}
          child={open}
          onDone={(next) => {
            setChildren(next);
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

function Assess({
  courseId,
  child,
  onDone,
  onClose,
}: {
  courseId: string;
  child: ChildAreas;
  onDone: (next: ChildAreas[]) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(child);
  const form = useSubmit(async () => onDone(await kinder.assess(courseId, draft)));
  return (
    <Dialog title={child.name} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {areas.map((area) => (
          <Choice
            key={area}
            label={texts.areas[area]}
            name={area}
            options={texts.levels}
            value={draft.levels[area]}
            onChange={(level) => setDraft({ ...draft, levels: { ...draft.levels, [area]: level } })}
          />
        ))}
        <TextArea
          label={t.comment}
          rows={4}
          maxLength={600}
          value={draft.comment}
          onChange={(e) => setDraft({ ...draft, comment: e.target.value })}
          error={form.fields.comment}
        />
        {form.message && <Notice>{form.message}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.save}
          </Button>
          <Button look="plain" onClick={onClose}>
            {t.cancel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Los niveles de un niño, para su familia. */
export function AreaList({ levels }: { levels: AreaLevels }) {
  return (
    <ul className="border-line bg-surface divide-line divide-y rounded-2xl border">
      {areas.map((area) => {
        const level = levels[area];
        const step = level === undefined ? 0 : level === 'START' ? 1 : level === 'PROCESS' ? 2 : 3;
        return (
          <li key={area} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
            <p className="min-w-0 flex-1 basis-40 text-lg font-semibold">{texts.areas[area]}</p>
            <span aria-hidden="true" className="flex gap-1.5">
              {[1, 2, 3].map((n) => (
                <span
                  key={n}
                  className={`h-3 w-8 rounded-full ${n <= step ? 'bg-ok' : 'bg-soft border-line border'}`}
                />
              ))}
            </span>
            <p className={`w-24 ${level ? 'font-semibold' : 'text-muted'}`}>
              {level ? texts.levels[level] : texts.noLevel}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
