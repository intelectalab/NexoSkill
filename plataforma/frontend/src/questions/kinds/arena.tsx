import { Timer } from 'lucide-react';
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useRef, useState } from 'react';

import { gameTexts as t } from '../gameTexts';

/** La zona donde se juega: color pleno y fichas blancas, igual en los dos temas. Lo que la rodea sigue sobrio. */
export function Arena({
  tone,
  label,
  children,
}: {
  /** El color de este juego: `bg-world-1` a `bg-world-5`. */
  tone: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      className={`${tone} text-label [&_:focus-visible]:outline-label grid gap-5 rounded-3xl p-4 sm:p-6`}
    >
      {children}
    </section>
  );
}

export function ArenaButton({
  quiet = false,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { quiet?: boolean }) {
  return (
    <button
      type="button"
      className={`rounded-button min-h-12 px-5 font-bold disabled:opacity-60 ${quiet ? 'border-label/70 enabled:hover:bg-label/15 border-2' : 'bg-label text-label-ink enabled:hover:brightness-95'} ${className}`}
      {...props}
    />
  );
}

/** El marcador: grande, y dicho con palabras. */
export function Score({ of }: { of: [name: string, value: number][] }) {
  return (
    <dl className="flex flex-wrap gap-2">
      {of.map(([name, value]) => (
        <div
          key={name}
          className="bg-label text-label-ink flex min-w-20 flex-1 flex-col-reverse items-center rounded-2xl px-3 py-2"
        >
          <dt className="text-[0.9375rem]">{name}</dt>
          <dd className="text-2xl font-bold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Lo que falta, contado aquí para mostrarlo. El tiempo que vale es el del servidor. */
export function TimeLeft({ left, onEnd }: { left: number; onEnd: () => void }) {
  const [end] = useState(() => Date.now() + left);
  const [now, setNow] = useState(left);
  const finish = useRef(onEnd);
  useEffect(() => {
    finish.current = onEnd;
  });
  useEffect(() => {
    const timer = setInterval(() => {
      const rest = Math.max(0, end - Date.now());
      setNow(rest);
      if (rest === 0) finish.current();
    }, 250);
    return () => clearInterval(timer);
  }, [end]);
  const seconds = Math.ceil(now / 1000);
  return (
    <p
      role="timer"
      aria-label={t.clockSaid(seconds)}
      className={`flex items-center gap-2 justify-self-end rounded-full px-4 py-1 text-xl font-bold tabular-nums ${seconds <= 10 ? 'bg-spark text-label-ink' : 'bg-label/20'}`}
    >
      <Timer aria-hidden="true" className="size-6" /> {t.clock(seconds)}
    </p>
  );
}

/** Lo que se puede elegir. El servidor acepta solo estos. */
export const times = [60, 120, 180, 300, 600, 900];
export const timeOptions: Record<string, string> = Object.fromEntries([
  ['', t.noTime],
  // Con un espacio delante, el navegador no las pone antes que «Sin tiempo»
  ...times.map((s) => [` ${String(s)}`, t.timeOf(s)]),
]);
export const timeValue = (seconds: number | null) =>
  seconds === null ? '' : ` ${String(seconds)}`;
export const timeFrom = (value: string) => (value.trim() === '' ? null : Number(value));
