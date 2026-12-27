import { Sparkles } from 'lucide-react';
import { useState } from 'react';

import { Button } from '../ui/Button';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { ai } from './api';
import { type Problem, Short } from './Short';
import { texts } from './texts';

const t = texts.read;
const MOST = [10, 20, 30, 40];

/** Archivos que solo la IA puede leer: se dice cuánto cuesta antes de mandarlos. */
export function ReadExams({
  names,
  busy,
  problem,
  onRead,
  onLeave,
}: {
  names: string[];
  busy: boolean;
  problem: Problem | null;
  onRead: (most: number) => void;
  onLeave: () => void;
}) {
  const [credits, error] = useLoad(ai.credits, 'read');
  const [most, setMost] = useState('20');
  return (
    <section className="border-line bg-surface grid gap-4 rounded-2xl border p-5">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <Sparkles aria-hidden="true" className="text-brand-ink size-5 shrink-0" />
        {t.title(names.length)}
      </h2>
      <ul className="grid list-disc gap-1 pl-6">
        {names.map((name, i) => (
          <li key={i} className="break-words">
            {name}
          </li>
        ))}
      </ul>
      <p>{t.detail}</p>
      <Loaded value={credits} error={error}>
        {(now) => {
          if (!now.open) return <Notice>{texts.closed}</Notice>;
          const cost = Number(most) * now.tariff.QUESTION * names.length;
          return (
            <div className="grid gap-4">
              <div className="sm:max-w-xs">
                <Select
                  label={t.most}
                  options={Object.fromEntries(MOST.map((n) => [String(n), t.upTo(n)]))}
                  value={most}
                  onChange={(e) => setMost(e.target.value)}
                />
              </div>
              <p className="font-semibold">{t.cost(now.tariff.QUESTION, cost, now.balance)}</p>
              <p className="text-muted">{t.privacy}</p>
              {problem && <Short problem={problem} onClose={onLeave} />}
              {!problem && now.balance < cost && (
                <Short
                  problem={{ limit: false, message: t.short(cost, now.balance), need: cost }}
                  onClose={onLeave}
                />
              )}
              <div className="flex flex-wrap gap-3">
                <Button disabled={busy || now.balance < cost} onClick={() => onRead(Number(most))}>
                  {t.go}
                </Button>
                <Button look="plain" disabled={busy} onClick={onLeave}>
                  {t.leave}
                </Button>
              </div>
            </div>
          );
        }}
      </Loaded>
    </section>
  );
}
