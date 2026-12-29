import { Lightbulb } from 'lucide-react';
import { useState } from 'react';

import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { guideTexts as t, type HowTo } from './guides';

function Steps({ guide }: { guide: HowTo }) {
  const say = useSay();
  return (
    <div className="grid gap-4">
      <ol className="grid gap-3">
        {guide.steps.map((step, i) => (
          <li key={step} className="flex gap-3">
            <span
              aria-hidden="true"
              className="bg-chip text-brand-ink grid size-7 shrink-0 place-items-center rounded-full text-[0.9375rem] font-bold"
            >
              {i + 1}
            </span>
            <span className="min-w-0 pt-0.5">{say(step)}</span>
          </li>
        ))}
      </ol>
      <p className="bg-soft rounded-xl px-4 py-3">
        <strong>{t.example}:</strong> {say(guide.example)}
      </p>
    </div>
  );
}

/** Siempre a mano, arriba. Se abre solo cuando la piden: no ocupa la pantalla. */
export function HowToButton({ guide, name }: { guide: HowTo; name: string }) {
  const say = useSay();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-brand-ink hover:bg-soft flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full text-[0.9375rem] font-semibold max-sm:w-11 sm:px-3"
      >
        <Lightbulb aria-hidden="true" className="size-5.5 sm:size-4.5" strokeWidth={1.8} />
        <span className="max-md:sr-only">{t.open}</span>
      </button>
      {open && (
        <Dialog title={t.about(say(name))} onClose={() => setOpen(false)}>
          <div className="grid gap-5">
            <Steps guide={guide} />
            <Button className="justify-self-start" onClick={() => setOpen(false)}>
              {t.done}
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
