import { CircleCheck } from 'lucide-react';
import { useState } from 'react';

import { Button } from '../../ui/Button';
import { Confirm } from '../../ui/Confirm';
import { type Imported, questions, type Stayed } from '../api';
import type { Picked } from '../QuestionPicker';
import { StayedList } from '../StayedList';
import { texts } from '../texts';

const t = texts.import;

/** Lo que se acaba de guardar, para usarlo o deshacerlo ahí mismo. */
export interface Taken {
  bank: string;
  questions: Picked[];
  published: boolean;
  /** Con qué se deshace. */
  imports: string[];
  /** Quedó algo por corregir en lo que se trajo. */
  left: boolean;
  /** Ya se deshizo: cuántas se quitaron y cuántas se quedaron por estar en uso. */
  undone: { gone: number; kept: number; stayed: Stayed[] } | null;
}

export const takenFrom = (bank: string, results: Imported[], left: boolean): Taken => ({
  bank,
  questions: results.flatMap((r) =>
    r.ready.flatMap(({ id, kind, name, shown }) =>
      id ? [{ id, kind, stem: shown.stem || name }] : [],
    ),
  ),
  published: results.some((r) => r.published),
  imports: results.flatMap((r) => (r.import ? [r.import] : [])),
  left,
  undone: null,
});

export function Saved({
  taken,
  onChange,
  onSee,
}: {
  taken: Taken;
  /** Se deshizo. */
  onChange: (next: Taken) => void;
  /** Ir a verlas en el banco. */
  onSee?: ((published: boolean) => void) | undefined;
}) {
  const [asking, setAsking] = useState(false);
  const { bank, questions: list, published, imports, undone } = taken;
  if (undone !== null)
    return (
      <div className="grid gap-1">
        <p role="status" className="text-ok font-semibold">
          {texts.undo.done(undone.gone, undone.kept)}
        </p>
        <StayedList list={undone.stayed} count={undone.kept} />
      </div>
    );
  return (
    <div className="bg-ok-soft grid justify-items-start gap-3 rounded-2xl p-5">
      <p role="status" className="text-ok flex items-center gap-2 text-lg font-bold">
        <CircleCheck aria-hidden="true" className="size-6 shrink-0" />{' '}
        {t.saved(list.length, published)}
      </p>
      {!published && <p>{t.savedDetail}</p>}
      <div className="flex flex-wrap items-center gap-4 empty:hidden">
        {onSee && (
          <Button look="plain" onClick={() => onSee(published)}>
            {published ? t.see : t.drafts}
          </Button>
        )}
        {imports.length > 0 && (
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="min-h-11 font-semibold underline"
          >
            {texts.undo.action}
          </button>
        )}
      </div>
      {asking && (
        <Confirm
          title={texts.undo.ask}
          detail={texts.undo.detail(list.length)}
          action={texts.undo.yes}
          onConfirm={async () => {
            let gone = 0;
            let kept = 0;
            const stayed: Stayed[] = [];
            for (const id of imports) {
              const done = await questions.undo(bank, id);
              gone += done.gone;
              kept += done.kept;
              stayed.push(...(done.stayed ?? []));
            }
            onChange({ ...taken, undone: { gone, kept, stayed } });
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  );
}
