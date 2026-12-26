import { CircleCheck } from 'lucide-react';

import { Button } from '../../ui/Button';
import { texts } from '../texts';

const t = texts.import;

export const Saved = ({ count, onDrafts }: { count: number; onDrafts: () => void }) => (
  <div className="bg-ok-soft grid justify-items-start gap-3 rounded-2xl p-5">
    <p role="status" className="text-ok flex items-center gap-2 text-lg font-bold">
      <CircleCheck aria-hidden="true" className="size-6 shrink-0" /> {t.saved(count)}
    </p>
    <p>{t.savedDetail}</p>
    <Button look="plain" onClick={onDrafts}>
      {t.drafts}
    </Button>
  </div>
);
