import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';

import { say } from '../say';
import { sounds } from '../../ui/sound';
import { art, type Sticker, stickers } from './art';
import { Big, Drawn, Gap } from './Drawn';
import type { Basket, Question } from './generators';
import { key, type Moves, pressable } from './parts';
import { colors } from './shapes';
import { texts } from './texts';

type Of<K extends Question['kind']> = { question: Extract<Question, { kind: K }> } & Moves;
const shelf = 'flex min-h-[124px] flex-wrap justify-center gap-[10px] sm:gap-[14px]';

/** Canastas: se toca una cosa y luego dónde va. */
export function Sort({ question: { things, baskets }, onRight, onStep, onSlip }: Of<'sort'>) {
  const [placed, setPlaced] = useState<number[]>([]);
  const [held, setHeld] = useState<number | null>(null);
  const drop = (basket: number) => {
    if (held === null) return say(texts.pickThing);
    setHeld(null);
    if (things[held]?.basket !== basket) return onSlip();
    setPlaced([...placed, held]);
    if (placed.length + 1 === things.length) onRight();
    else onStep();
  };
  return (
    <div className="grid w-full justify-items-center gap-5">
      <div className={shelf}>
        {things.map(
          (thing, i) =>
            !placed.includes(i) && (
              <button
                key={i}
                type="button"
                aria-pressed={held === i}
                onClick={() => {
                  sounds.pop();
                  setHeld(held === i ? null : i);
                }}
                className={held === i ? key.chosen : key.plain}
              >
                <Drawn shown={thing.shown} />
              </button>
            ),
        )}
      </div>
      <div className="flex w-full justify-center gap-3 sm:gap-5">
        {baskets.map((basket, i) => (
          <button
            key={basket.name}
            type="button"
            aria-label={texts.basket(basket.name)}
            onClick={() => drop(i)}
            className="bg-kid-wood grid min-h-40 max-w-[210px] min-w-0 flex-1 cursor-pointer content-between justify-items-center rounded-t-3xl rounded-b-[60px] p-3 text-white shadow-[0_8px_0_var(--color-kid-wood-deep)] sm:min-h-[190px] sm:min-w-[210px]"
          >
            <span className="flex min-h-[104px] flex-wrap justify-center gap-[3px] *:w-12">
              {placed
                .filter((p) => things[p]?.basket === i)
                .map((p) => (
                  <span key={p} className="*:w-12!">
                    {things[p] && <Drawn shown={things[p].shown} />}
                  </span>
                ))}
            </span>
            <BasketMark basket={basket} />
          </button>
        ))}
      </div>
    </div>
  );
}

function BasketMark({ basket }: { basket: Basket }) {
  if ('color' in basket)
    return (
      <span
        className={`h-[34px] w-full max-w-24 rounded-full border-4 border-white ${colors[basket.color].back}`}
      />
    );
  if ('place' in basket)
    return basket.place === 'water' ? (
      <svg viewBox="0 0 100 60" className="w-full max-w-[110px]" aria-hidden="true">
        <rect width="100" height="60" rx="10" className="fill-kid-pen" />
        <path
          d="M0 20q12-10 25 0t25 0t25 0t25 0"
          strokeWidth="6"
          className="fill-none stroke-white"
        />
      </svg>
    ) : (
      <svg viewBox="0 0 100 60" className="w-full max-w-[110px]" aria-hidden="true">
        <rect width="100" height="60" rx="10" className="fill-kid-good" />
        <path d="M12 60l8-22 8 22M42 60l8-28 8 28M72 60l8-20 8 20" className="fill-kid-ani-deep" />
      </svg>
    );
  return (
    <span className="text-[24px] leading-tight font-extrabold sm:text-[30px]">{basket.name}</span>
  );
}

/** Sombras: se toca un dibujo y luego su sombra. */
export function Shadow({ question: { drawings, shadows }, onRight, onStep, onSlip }: Of<'shadow'>) {
  const [found, setFound] = useState<Sticker[]>([]);
  const [held, setHeld] = useState<Sticker | null>(null);
  const drop = (shadow: Sticker) => {
    if (held === null) return say(texts.pickDrawing);
    setHeld(null);
    if (held !== shadow) return onSlip();
    setFound([...found, shadow]);
    if (found.length + 1 === drawings.length) onRight();
    else onStep();
  };
  return (
    <div className="grid justify-items-center gap-5">
      <div className={shelf}>
        {drawings.map((d) =>
          found.includes(d) ? (
            <span key={d} className="w-[94px] sm:w-32" />
          ) : (
            <button
              key={d}
              type="button"
              aria-pressed={held === d}
              aria-label={stickers[d]}
              onClick={() => {
                setHeld(held === d ? null : d);
                say(stickers[d]);
              }}
              className={held === d ? key.chosen : key.plain}
            >
              <img src={art(d)} alt="" draggable={false} className="w-[70px] sm:w-24" />
            </button>
          ),
        )}
      </div>
      <div className={shelf}>
        {shadows.map((d, i) => (
          <button
            key={d}
            type="button"
            disabled={found.includes(d)}
            // Quien no ve la pantalla necesita saber cuál es; a los demás se la dice el dibujo
            aria-label={found.includes(d) ? stickers[d] : texts.shadowOf(stickers[d])}
            onClick={() => drop(d)}
            data-shadow={i}
            className={
              found.includes(d) ? key.right : key.plain.replace('bg-white', 'bg-kid-shade')
            }
          >
            <img
              src={art(d)}
              alt=""
              draggable={false}
              className={`w-[70px] sm:w-[110px] ${found.includes(d) ? '' : 'opacity-26 brightness-0'}`}
            />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Parejas. Dos distintas se tapan solas y no cuentan como error: hay que descubrirlas. */
export function Pairs({ question: { cards }, onRight, onStep }: Of<'pairs'>) {
  const [open, setOpen] = useState<number[]>([]);
  const [found, setFound] = useState<Sticker[]>([]);
  useEffect(() => {
    if (open.length < 2) return;
    const timer = setTimeout(() => setOpen([]), 1100);
    return () => clearTimeout(timer);
  }, [open]);
  const turn = (i: number) => {
    const card = cards[i];
    const other = open[0];
    if (open.length > 1 || !card) return;
    if (other === undefined || cards[other] !== card) {
      sounds.pop();
      return setOpen([...open, i]);
    }
    setOpen([]);
    setFound([...found, card]);
    if ((found.length + 1) * 2 === cards.length) onRight();
    else onStep();
  };
  return (
    <div
      className={`mx-auto grid w-full justify-center gap-[13px] ${
        cards.length > 6
          ? 'grid-cols-[repeat(3,minmax(0,132px))] sm:grid-cols-[repeat(4,minmax(0,132px))]'
          : 'grid-cols-[repeat(3,minmax(0,132px))]'
      }`}
    >
      {cards.map((card, i) => {
        const shown = open.includes(i) || found.includes(card);
        return (
          <button
            key={i}
            type="button"
            disabled={shown}
            aria-label={shown ? stickers[card] : texts.card(i + 1)}
            onClick={() => turn(i)}
            className={`grid aspect-square place-items-center rounded-[26px] p-[6px] ${
              shown
                ? 'bg-white shadow-[0_7px_0_var(--color-kid-sand)]'
                : `${pressable} [--drop:7px]`
            }`}
          >
            {shown ? (
              <img src={art(card)} alt="" draggable={false} className="w-[88px]" />
            ) : (
              <svg viewBox="0 0 100 100" aria-hidden="true" className="w-[70px] fill-white/85">
                <path d="M50 8L63 37L94 39L70 59L78 90L50 73L22 90L30 59L6 39L37 37Z" />
              </svg>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Tocar en orden. Cada acierto queda con su número. */
export function Order({ question: { things }, onRight, onStep, onSlip }: Of<'order'>) {
  const [next, setNext] = useState(0);
  return (
    <div className="flex flex-wrap items-end justify-center gap-4">
      {things.map(({ shown, place }, i) => (
        <button
          key={i}
          type="button"
          disabled={place < next}
          onClick={() => {
            if (place !== next) return onSlip();
            setNext(next + 1);
            if (next + 1 === things.length) onRight();
            else onStep();
          }}
          className={place < next ? key.right : key.plain}
        >
          <Drawn shown={shown} />
          {place < next && (
            <b className="bg-kid-ani-deep absolute -top-4 -right-3 grid size-[42px] place-items-center rounded-full text-[20px] text-white">
              {place + 1}
            </b>
          )}
        </button>
      ))}
    </div>
  );
}

const bubbleColors = [
  'bg-kid-red text-white',
  'bg-kid-pen text-white',
  'bg-kid-yellow text-kid-ink',
  'bg-kid-ani-deep text-white',
  'bg-kid-for text-white',
  'bg-kid-orange text-kid-ink',
];

/** Burbujas: se revientan las que van; las otras siguen flotando. */
export function Pop({ question: { bubbles }, onRight, onStep, onSlip }: Of<'pop'>) {
  const [popped, setPopped] = useState<number[]>([]);
  const goal = bubbles.filter((b) => b.right).length;
  return (
    <div className="grid grid-cols-[repeat(3,94px)] justify-center gap-[14px] pt-5 sm:grid-cols-[repeat(3,132px)] sm:gap-x-[30px] sm:gap-y-[22px]">
      {bubbles.map((bubble, i) =>
        popped.includes(i) ? (
          <span key={i} className="size-[94px] sm:size-[132px]" />
        ) : (
          <button
            key={i}
            type="button"
            onClick={() => {
              if (!bubble.right) return onSlip();
              setPopped([...popped, i]);
              if (popped.length + 1 === goal) onRight();
              else onStep();
            }}
            style={{ animationDuration: `${String(2.6 + i * 0.35)}s` }}
            className={`animate-kid-float size-[94px] cursor-pointer rounded-full border-6 border-white text-[34px] font-extrabold outline-3 outline-white/70 sm:size-[132px] sm:text-[50px] ${bubbleColors[i % 6] ?? ''}`}
          >
            {bubble.text}
          </button>
        ),
      )}
    </div>
  );
}

/** Armar la palabra tocando sus sílabas en orden. */
export function Build({
  question: { drawing, syllables, pieces },
  onRight,
  onStep,
  onSlip,
}: Of<'build'>) {
  const [used, setUsed] = useState<number[]>([]);
  return (
    <div className="grid justify-items-center gap-5">
      <img src={art(drawing)} alt={stickers[drawing]} draggable={false} className="w-[130px]" />
      <div className="flex gap-[9px]">
        {syllables.map((_, i) => {
          const piece = pieces[used[i] ?? -1];
          return piece ? (
            <span
              key={i}
              className="border-kid-sand grid h-[74px] min-w-[92px] place-items-center rounded-2xl border-4 bg-white px-2 text-[36px] font-extrabold sm:text-[44px]"
            >
              {piece.toUpperCase()}
            </span>
          ) : (
            <Gap key={i} className="h-[74px] min-w-[92px] bg-white" />
          );
        })}
      </div>
      <div className="flex flex-wrap justify-center gap-[10px] sm:gap-[18px]">
        {pieces.map((piece, i) => (
          <button
            key={i}
            type="button"
            disabled={used.includes(i)}
            onClick={() => {
              if (piece !== syllables[used.length]) return onSlip();
              setUsed([...used, i]);
              if (used.length + 1 === syllables.length) return onRight();
              onStep();
              say(piece);
            }}
            className={`${key.plain} ${used.includes(i) ? 'opacity-30' : ''}`}
          >
            {used.includes(i) ? <Check aria-hidden="true" className="size-10" /> : null}
            {!used.includes(i) && <Big>{piece.toUpperCase()}</Big>}
          </button>
        ))}
      </div>
    </div>
  );
}
