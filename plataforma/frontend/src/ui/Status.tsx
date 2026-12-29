import type { ReactNode } from 'react';

const tones = {
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn',
  bad: 'bg-bad-soft text-bad',
  plain: 'bg-soft text-ink',
  urgent: 'bg-bad text-surface',
};
export type Tone = keyof typeof tones;

/** Cómo está algo: su nombre y su color, con un punto para que se vea de lejos. Sin color es una etiqueta, sin punto. */
export function Status({ tone = 'plain', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[0.9375rem] font-semibold ${tones[tone]}`}
    >
      {tone !== 'plain' && (
        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      )}
      {children}
    </span>
  );
}
