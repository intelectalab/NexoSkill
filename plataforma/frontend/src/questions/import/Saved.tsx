import { CircleCheck } from 'lucide-react';
import { useState } from 'react';

import { Button } from '../../ui/Button';
import { Confirm } from '../../ui/Confirm';
import { texts } from '../texts';

const t = texts.import;

export function Saved({
  count,
  published,
  onDrafts,
  onUndo = null,
}: {
  count: number;
  published: boolean;
  /** Ir a verlas en el banco. */
  onDrafts: (published: boolean) => void;
  onUndo?: (() => Promise<void>) | null;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <div className="bg-ok-soft grid justify-items-start gap-3 rounded-2xl p-5">
      <p role="status" className="text-ok flex items-center gap-2 text-lg font-bold">
        <CircleCheck aria-hidden="true" className="size-6 shrink-0" /> {t.saved(count, published)}
      </p>
      {!published && <p>{t.savedDetail}</p>}
      <div className="flex flex-wrap items-center gap-4">
        <Button look="plain" onClick={() => onDrafts(published)}>
          {published ? t.see : t.drafts}
        </Button>
        {onUndo && (
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="min-h-11 font-semibold underline"
          >
            {texts.undo.action}
          </button>
        )}
      </div>
      {asking && onUndo && (
        <Confirm
          title={texts.undo.ask}
          detail={texts.undo.detail(count)}
          action={texts.undo.yes}
          onConfirm={onUndo}
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  );
}
