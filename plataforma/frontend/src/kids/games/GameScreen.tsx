import { X } from 'lucide-react';
import { useState } from 'react';

import { say, useSay } from '../say';
import { sounds } from '../../ui/sound';
import type { Won } from './api';
import { art, isSticker, stickers } from './art';
import { Build, Order, Pairs, Pop, Shadow, Sort } from './Mechanics';
import { Choose } from './Choose';
import { type Game, type Question, rounds } from './generators';
import { BigButton, type Moves, RoundButton, Speaker } from './parts';
import { texts } from './texts';
import { Trace } from './Trace';
import type { WorldId } from './worlds';

/** Una partida: unas pocas preguntas y el premio. Equivocarse no resta, solo se prueba otra vez. */
export function GameScreen({
  world,
  game,
  ageGroup,
  save,
  onNext,
  onLeave,
}: {
  world: WorldId;
  game: Game;
  ageGroup: number;
  save: (slips: number) => Promise<Won>;
  /** Null: no hay otro después. */
  onNext: (() => void) | null;
  onLeave: () => void;
}) {
  const [questions] = useState(() => rounds(game, ageGroup));
  const [at, setAt] = useState(0);
  const [slips, setSlips] = useState(0);
  const [state, setState] = useState<'asked' | 'almost' | 'right'>('asked');
  const [won, setWon] = useState<Won | 'saving' | 'failed' | null>(null);

  const finish = () => {
    setWon('saving');
    save(slips).then(
      (prize) => {
        setWon(prize);
        sounds.won();
        const name = prize.sticker && isSticker(prize.sticker) ? stickers[prize.sticker] : null;
        say(name ? texts.stickerSaid(name) : texts.end);
      },
      () => {
        setWon('failed');
        say(texts.notSaved);
      },
    );
  };
  const question = questions[at];

  const praise =
    question?.kind === 'choose' && question.after
      ? `${texts.right} ${question.after}`
      : texts.right;

  if (won !== null || !question)
    return (
      <Prize
        won={won ?? 'saving'}
        world={world}
        onRetry={finish}
        onNext={onNext}
        onLeave={onLeave}
      />
    );

  return (
    <div className={`kid-${world} kid-paper grid min-h-dvh grid-rows-[auto_1fr_auto]`}>
      <header className="flex items-center gap-3 bg-(--kid) px-[max(14px,4vw)] py-[11px]">
        <RoundButton label={texts.leave} onClick={onLeave}>
          <X aria-hidden="true" strokeWidth={4} className="size-7" />
        </RoundButton>
        <div
          role="img"
          aria-label={texts.progress(at + 1, questions.length)}
          className="flex flex-1 justify-center gap-3 pr-[62px]"
        >
          {questions.map((_, i) => (
            <i
              key={i}
              className={`size-[26px] rounded-full ${
                i < at || (state === 'right' && i === at) ? 'bg-kid-gold' : 'bg-white/33'
              }`}
            />
          ))}
        </div>
      </header>
      <main className="grid content-center px-4 py-5">
        <Asked key={at} text={question.say} />
        <Mechanic
          key={`q${String(at)}`}
          question={question}
          onRight={() => {
            setState('right');
            sounds.right();
            say(praise);
          }}
          onStep={() => {
            setState('asked');
            sounds.pop();
          }}
          onSlip={() => {
            setSlips(slips + 1);
            setState('almost');
            sounds.almost();
            say(texts.almost);
          }}
        />
      </main>
      <footer className="bg-kid-grass flex min-h-[84px] items-center gap-3 rounded-t-[50%_26px] px-[max(16px,4vw)] py-[6px] sm:min-h-[108px]">
        <img
          src={art(state === 'almost' ? 'guide-sad' : 'guide-happy')}
          alt=""
          className="w-16 shrink-0 sm:w-28"
        />
        <p role="status" className="mr-auto">
          {state !== 'asked' && (
            <span className="block rounded-3xl bg-white px-3 py-2 text-[20px] leading-tight font-extrabold sm:px-[22px] sm:text-[27px]">
              {state === 'right' ? praise : texts.almost}
            </span>
          )}
        </p>
        {state === 'right' && (
          <BigButton
            yellow
            autoFocus
            onClick={() => {
              if (at + 1 >= questions.length) return finish();
              setAt(at + 1);
              setState('asked');
            }}
          >
            {texts.next}
          </BigButton>
        )}
      </footer>
    </div>
  );
}

function Asked({ text }: { text: string }) {
  useSay(text);
  return (
    <div className="mx-auto mb-[14px] flex max-w-[900px] items-center justify-center gap-4">
      <Speaker text={text} />
      <h1 className="text-[clamp(23px,3.4vw,33px)] leading-[1.15] font-bold">{text}</h1>
    </div>
  );
}

function Mechanic({ question, ...on }: { question: Question } & Moves) {
  switch (question.kind) {
    case 'choose':
      return <Choose question={question} {...on} />;
    case 'trace':
      return <Trace question={question} {...on} />;
    case 'sort':
      return <Sort question={question} {...on} />;
    case 'shadow':
      return <Shadow question={question} {...on} />;
    case 'pairs':
      return <Pairs question={question} {...on} />;
    case 'order':
      return <Order question={question} {...on} />;
    case 'pop':
      return <Pop question={question} {...on} />;
    case 'build':
      return <Build question={question} {...on} />;
  }
}

const confetti = [
  'bg-kid-gold',
  'bg-kid-let',
  'bg-kid-for',
  'bg-kid-good',
  'bg-kid-pen',
  'bg-white',
];

function Prize({
  won,
  world,
  onRetry,
  onNext,
  onLeave,
}: {
  won: Won | 'saving' | 'failed';
  world: WorldId;
  onRetry: () => void;
  onNext: (() => void) | null;
  onLeave: () => void;
}) {
  const box = `kid-${world} relative grid min-h-dvh place-items-center overflow-hidden bg-(--kid) p-5 text-center text-white`;
  if (won === 'saving')
    return (
      <main className={box}>
        <img src={art('guide-happy')} alt="" className="w-[170px]" />
      </main>
    );
  if (won === 'failed')
    return (
      <main className={box}>
        <div className="grid justify-items-center gap-5">
          <img src={art('guide-sad')} alt="" className="w-[170px]" />
          <p role="alert" className="text-[27px] leading-tight font-bold">
            {texts.notSaved}
          </p>
          <BigButton yellow autoFocus onClick={onRetry}>
            {texts.retry}
          </BigButton>
        </div>
      </main>
    );
  const sticker = won.sticker && isSticker(won.sticker) ? won.sticker : null;
  return (
    <main className={box}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {Array.from({ length: 26 }, (_, i) => (
          <i
            key={i}
            style={{ left: `${String(i * 3.9)}%`, animationDelay: `${String((i * 0.137) % 1.3)}s` }}
            className={`animate-kid-fall absolute -top-[30px] h-6 w-[15px] rounded ${confetti[i % 6] ?? ''}`}
          />
        ))}
      </div>
      <div className="relative grid justify-items-center gap-[14px]">
        <img src={art('guide-happy')} alt="" className="w-[170px]" />
        <h1 className="text-[clamp(32px,5.5vw,54px)] leading-none font-extrabold">{texts.end}</h1>
        <PrizeStars stars={won.stars} />
        {sticker && (
          <>
            <span className="-rotate-4 rounded-[30px] bg-white px-[22px] py-3 shadow-[0_8px_0_#0002]">
              <img src={art(sticker)} alt="" className="w-[120px]" />
            </span>
            <p className="text-[20px] font-semibold">
              {texts.sticker} <b className="font-extrabold">{stickers[sticker]}</b>
            </p>
          </>
        )}
        <div className="mt-1 flex flex-wrap justify-center gap-4">
          {onNext && (
            <BigButton yellow autoFocus onClick={onNext}>
              {texts.nextGame}
            </BigButton>
          )}
          <BigButton autoFocus={onNext === null} onClick={onLeave}>
            {texts.back}
          </BigButton>
        </div>
      </div>
    </main>
  );
}

function PrizeStars({ stars }: { stars: number }) {
  return (
    <span role="img" aria-label={`${texts.won(stars, 3)} estrellas`} className="flex gap-[10px]">
      {[1, 2, 3].map((n) => (
        <svg key={n} viewBox="0 0 100 100" className="w-[76px]">
          <path
            d="M50 6L63 36L95 39L71 60L78 92L50 75L22 92L29 60L5 39L37 36Z"
            strokeWidth="4"
            strokeLinejoin="round"
            className={`stroke-white ${n <= stars ? 'fill-kid-gold' : 'fill-white/33'}`}
          />
        </svg>
      ))}
    </span>
  );
}
