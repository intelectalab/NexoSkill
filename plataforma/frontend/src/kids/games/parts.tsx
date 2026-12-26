import type { ReactNode } from 'react';

import { say } from '../say';
import { art } from './art';
import { texts } from './texts';
import type { WorldId } from './worlds';

/** Lo que una mecánica avisa a la partida: terminó, dio un paso o se equivocó. */
export interface Moves {
  onRight: () => void;
  onStep: () => void;
  onSlip: () => void;
}

/** Un botón de los que se hunden al tocarlos. Lleva la sombra de su mundo: va dentro de una clase `kid-…`. */
export const pressable =
  'cursor-pointer bg-(--kid) text-white shadow-[0_var(--drop)_0_var(--kid-deep)] active:translate-y-[calc(var(--drop)*0.7)] active:shadow-[0_2px_0_var(--kid-deep)]';

/** Los botones redondeados blancos y amarillos: «Seguir», «Volver», «Ayúdame». */
export function BigButton({
  yellow = false,
  autoFocus = false,
  onClick,
  children,
}: {
  yellow?: boolean;
  autoFocus?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      ref={autoFocus ? focus : undefined}
      onClick={onClick}
      className={`text-kid-ink min-h-16 cursor-pointer rounded-full px-6 py-2 text-[20px] font-extrabold active:translate-y-[5px] active:shadow-none sm:px-8 sm:text-[23px] ${
        yellow
          ? 'bg-kid-gold shadow-[0_7px_0_var(--color-kid-gold-deep)]'
          : 'bg-white shadow-[0_7px_0_#0002]'
      }`}
    >
      {children}
    </button>
  );
}
const focus = (button: HTMLButtonElement | null) => button?.focus({ preventScroll: true });

/** El botón blanco y redondo de arriba: volver o salir. */
export function RoundButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="text-kid-ink grid size-[62px] shrink-0 cursor-pointer place-items-center rounded-full bg-white shadow-[0_5px_0_#0002] active:translate-y-[4px] active:shadow-none"
    >
      {children}
    </button>
  );
}

/** Vuelve a decir algo. Se ve aunque el equipo no tenga voz: el dibujo acompaña al texto. */
export function Speaker({ text, label = texts.listen }: { text: string; label?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => say(text)}
      className={`${pressable} grid size-[60px] shrink-0 place-items-center rounded-full [--drop:6px] sm:size-[78px]`}
    >
      <SpeakerMark />
    </button>
  );
}
export function SpeakerMark() {
  return (
    <svg viewBox="0 0 40 40" width="40" aria-hidden="true" className="fill-white stroke-white">
      <path stroke="none" d="M6 15v10h7l10 8V7L13 15z" />
      <path
        fill="none"
        strokeWidth="3.5"
        strokeLinecap="round"
        d="M28 13q6 7 0 14M32 8q11 12 0 24"
      />
    </svg>
  );
}

/** La marca de un mundo. Las letras y los números van escritos con la letra de los niños. */
export function WorldMark({ world, className = '' }: { world: WorldId; className?: string }) {
  const word = { num: '123', let: 'Aa' }[world as 'num' | 'let'] as string | undefined;
  if (word)
    return (
      <svg viewBox="0 0 100 100" aria-hidden="true" className={`${className} fill-white`}>
        <text x="50" y="72" textAnchor="middle" fontSize="60" fontWeight="800">
          {word}
        </text>
      </svg>
    );
  const file = { for: 'world-shapes', ani: 'cat', pen: 'world-think' }[
    world as 'for' | 'ani' | 'pen'
  ] as 'world-shapes';
  return <img src={art(file)} alt="" className={className} draggable={false} />;
}

/** El total de estrellas. */
export function StarTotal({ total }: { total: number }) {
  return (
    <span className="text-kid-ink rounded-full bg-white px-5 py-1 text-[24px] font-extrabold whitespace-nowrap">
      <span aria-hidden="true" className="text-kid-star">
        ★{' '}
      </span>
      <span aria-hidden="true">{total}</span>
      <span className="sr-only">{texts.stars(total)}</span>
    </span>
  );
}

export function Hills() {
  return (
    <img
      src={art('hills')}
      alt=""
      className="pointer-events-none absolute inset-x-0 bottom-0 h-[min(46vh,300px)] w-full max-w-none object-cover object-bottom"
    />
  );
}

const shape =
  'relative grid min-h-[94px] min-w-[94px] place-items-center rounded-[32px] border-5 px-2 py-2 sm:min-h-[118px] sm:min-w-32 sm:px-3';
/** Las piezas blancas que se tocan en un juego. */
export const key = {
  plain: `${shape} border-kid-sand bg-white shadow-[0_7px_0_var(--color-kid-sand)] enabled:cursor-pointer enabled:hover:border-(--kid)`,
  chosen: `${shape} -translate-y-2 cursor-pointer border-(--kid) bg-white shadow-[0_7px_0_var(--kid)]`,
  right: `${shape} border-kid-good bg-kid-good-soft shadow-[0_7px_0_var(--color-kid-good)]`,
};
