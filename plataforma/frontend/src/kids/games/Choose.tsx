import { useState } from 'react';

import { art, type Sticker } from './art';
import type { Question, Shown } from './generators';

type Choice = Extract<Question, { kind: 'choose' }>;

/** Tocar la respuesta. La que no era se apaga y se sigue probando. */
export function Choose({
  question,
  onRight,
  onSlip,
}: {
  question: Choice;
  onRight: () => void;
  onSlip: () => void;
}) {
  const [tried, setTried] = useState<number[]>([]);
  const [found, setFound] = useState(false);
  const touch = (i: number) => {
    if (i === question.answer) {
      setFound(true);
      onRight();
    } else {
      setTried([...tried, i]);
      onSlip();
    }
  };
  return (
    <div className="grid justify-items-center gap-5">
      <div className="rounded-[34px] bg-white px-6 py-4 shadow-[0_7px_0_#0000000f]">
        <Drawn shown={question.shown} />
      </div>
      <div className="flex flex-wrap justify-center gap-[10px] sm:gap-[18px]">
        {question.options.map((option, i) => (
          <button
            key={i}
            type="button"
            disabled={found || tried.includes(i)}
            onClick={() => touch(i)}
            className={`grid min-h-[94px] min-w-[94px] place-items-center rounded-[32px] border-5 px-3 py-2 sm:min-h-[118px] sm:min-w-32 ${
              found && i === question.answer
                ? 'border-kid-good bg-kid-good-soft shadow-[0_7px_0_var(--color-kid-good)]'
                : `border-kid-sand bg-white shadow-[0_7px_0_var(--color-kid-sand)] enabled:cursor-pointer enabled:hover:border-(--kid) ${
                    tried.includes(i) ? 'animate-kid-shake opacity-30' : ''
                  }`
            }`}
          >
            <Drawn shown={option} />
          </button>
        ))}
      </div>
    </div>
  );
}

function Drawn({ shown }: { shown: Shown }) {
  if (shown.type === 'number')
    return (
      <span className="block text-[46px] leading-[1.1] font-extrabold sm:text-[62px]">
        {shown.value}
      </span>
    );
  if (shown.type === 'group')
    return (
      <Group
        drawing={shown.drawing}
        count={shown.count}
        size="w-[54px] sm:w-[74px]"
        room="max-w-[520px]"
      />
    );
  const size = 'w-[34px] sm:w-[46px]';
  return (
    <span className="flex items-center gap-3 sm:gap-[18px]">
      <Group drawing={shown.drawing} count={shown.first} size={size} room="max-w-[220px]" />
      <b className="text-[44px] leading-none font-extrabold sm:text-[58px]">+</b>
      <Group drawing={shown.drawing} count={shown.second} size={size} room="max-w-[220px]" />
    </span>
  );
}

/** No se dice cuántos hay: contarlos es el juego. */
function Group({
  drawing,
  count,
  size,
  room,
}: {
  drawing: Sticker;
  count: number;
  size: string;
  room: string;
}) {
  return (
    <span className={`flex flex-wrap justify-center gap-[9px] ${room}`}>
      {Array.from({ length: count }, (_, i) => (
        <img key={i} src={art(drawing)} alt="" draggable={false} className={size} />
      ))}
    </span>
  );
}
