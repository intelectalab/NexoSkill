import { useEffect, useRef } from 'react';

import { when } from '../dates';
import { PlainText } from '../participation/common';

/** Lo que se dijeron, de lo primero a lo último. Se abre en lo último. */
export function Said({
  messages,
  you,
}: {
  messages: { id: string; mine: boolean; author: string; body: string; at: string }[];
  you: string;
}) {
  const end = useRef<HTMLLIElement>(null);
  const count = messages.length;
  useEffect(() => {
    // Entre llaves: hay navegadores que devuelven una promesa, y React la tomaría por limpieza
    end.current?.scrollIntoView({ block: 'center' });
  }, [count]);
  return (
    <ul className="grid gap-3">
      {messages.map((m, i) => (
        <li
          key={m.id}
          ref={i === count - 1 ? end : undefined}
          className={`grid max-w-[85%] gap-1 rounded-2xl px-4 py-3 ${
            m.mine ? 'bg-soft justify-self-end' : 'border-line bg-surface justify-self-start border'
          }`}
        >
          <p className="text-muted flex flex-wrap gap-x-2 text-[15px]">
            <span className="text-ink font-semibold break-words">{m.mine ? you : m.author}</span>
            <span>{when(m.at)}</span>
          </p>
          <PlainText text={m.body} />
        </li>
      ))}
    </ul>
  );
}
