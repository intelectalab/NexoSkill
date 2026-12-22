import { Volume2 } from 'lucide-react';

import { drawing } from '../questions/board/catalog';
import { say } from './say';
import { texts } from './texts';

/** Vuelve a decir algo. */
export function SayButton({ text, label = texts.listen }: { text: string; label?: string }) {
  if (!('speechSynthesis' in window)) return null;
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => say(text)}
      className="bg-brand text-on-brand grid size-14 shrink-0 place-items-center rounded-full hover:brightness-110"
    >
      <Volume2 aria-hidden="true" className="size-8" />
    </button>
  );
}

/** Un dibujo sobre blanco, también en modo oscuro: sus contornos son oscuros. */
export function Picture({ code, className = '' }: { code: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full bg-white ${className}`}
    >
      <img src={drawing(code).url} alt="" draggable={false} className="w-[80%]" />
    </span>
  );
}

export function Stars({
  got,
  of,
  className = 'size-7',
}: {
  got: number;
  of: number;
  className?: string;
}) {
  return (
    <span role="img" aria-label={texts.starsOf(got, of)} className="flex justify-center gap-1">
      {Array.from({ length: of }, (_, i) => (
        <img
          key={i}
          src={drawing('star').url}
          alt=""
          className={`${className} ${i < got ? '' : 'opacity-25 grayscale'}`}
        />
      ))}
    </span>
  );
}
