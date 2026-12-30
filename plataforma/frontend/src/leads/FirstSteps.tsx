import { X } from 'lucide-react';

import type { OpenLead } from './api';
import { texts } from './texts';

const t = texts.first;
export type Aim = keyof typeof t.do;

/** La primera vez: los tres datos que llenan los números de arriba. Se va sola cuando ya están. */
export function FirstSteps({
  lead,
  onAim,
  onClose,
}: {
  lead: OpenLead;
  onAim: (what: Aim) => void;
  onClose: () => void;
}) {
  const missing = (
    [
      ['amount', lead.amount],
      ['close', lead.close_on],
      ['next', lead.next],
    ] as const
  ).filter(([, value]) => !value);
  if (missing.length === 0) return null;
  return (
    <div
      role="note"
      className="bg-soft flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl py-1 pr-1 pl-4"
    >
      <span className="min-w-0 flex-1 basis-56">{t.about}</span>
      {missing.map(([what]) => (
        <button
          key={what}
          type="button"
          onClick={() => onAim(what)}
          className="text-brand-ink min-h-11 font-semibold underline"
        >
          {t.do[what]}
        </button>
      ))}
      <button
        type="button"
        aria-label={t.close}
        onClick={onClose}
        className="grid size-11 shrink-0 place-items-center rounded-full"
      >
        <X aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}
