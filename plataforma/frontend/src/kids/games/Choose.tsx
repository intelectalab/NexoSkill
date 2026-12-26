import { useState } from 'react';

import { Drawn } from './Drawn';
import type { Question } from './generators';
import { key, type Moves } from './parts';

/** Tocar la respuesta. La que no era se apaga y se sigue probando. */
export function Choose({
  question,
  onRight,
  onSlip,
}: { question: Extract<Question, { kind: 'choose' }> } & Moves) {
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
      {question.shown && (
        <div className="rounded-[34px] bg-white px-4 py-4 shadow-[0_7px_0_#0000000f] sm:px-6">
          <Drawn shown={question.shown} />
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-[10px] sm:gap-[18px]">
        {question.options.map((option, i) => (
          <button
            key={i}
            type="button"
            disabled={found || tried.includes(i)}
            onClick={() => touch(i)}
            className={
              found && i === question.answer
                ? key.right
                : `${key.plain} ${tried.includes(i) ? 'animate-kid-shake opacity-30' : ''}`
            }
          >
            <Drawn shown={option} />
          </button>
        ))}
      </div>
    </div>
  );
}
