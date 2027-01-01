import { useEffect, useRef } from 'react';

import { when } from '../dates';
import { RichText } from '../ui/RichText';

/** Lo que se dijeron, de lo primero a lo último. Se abre en lo último. */
export function Said({
  messages,
  you,
}: {
  messages: { id: string; mine: boolean; author: string; body: string; at: string }[];
  you: string;
}) {
  const end = useRef<HTMLLIElement>(null);
  const last = messages.at(-1)?.id;
  useEffect(() => {
    // Entre llaves: hay navegadores que devuelven una promesa, y React la tomaría por limpieza
    end.current?.scrollIntoView({ block: 'center' });
    // Ver los anteriores no mueve a nadie de donde está leyendo
  }, [last]);
  return (
    <ul className="grid gap-3">
      {messages.map((m) => (
        <li
          key={m.id}
          ref={m.id === last ? end : undefined}
          className={`grid max-w-[85%] gap-1 rounded-2xl px-4 py-3 ${
            m.mine ? 'bg-soft justify-self-end' : 'border-line bg-surface justify-self-start border'
          }`}
        >
          <p className="text-muted flex flex-wrap gap-x-2 text-[0.9375rem]">
            <span className="text-ink font-semibold break-words">{m.mine ? you : m.author}</span>
            <span>{when(m.at)}</span>
          </p>
          <RichText text={m.body} />
        </li>
      ))}
    </ul>
  );
}
