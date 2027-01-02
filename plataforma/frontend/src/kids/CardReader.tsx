import { useState } from 'react';

import { asApiError } from '../http';
import type { Me } from '../institution/api';
import { useCodeReader } from '../ui/useCodeReader';
import { kids } from './api';
import { say } from './say';
import { texts } from './texts';

const t = texts.faces.card;

/** El secreto de una tarjeta, o null si el código es de otra cosa. No se abre ninguna dirección leída. */
export const cardIn = (read: string): string | null =>
  /\/aula#tarjeta-([\w-]+)$/.exec(read)?.[1] ?? null;

/** «Muestra tu tarjeta»: la imagen de la cámara no se guarda ni sale del equipo. */
export function CardReader({ onEnter }: { onEnter: (me: Me) => void }) {
  const [problem, setProblem] = useState<string | null>(null);
  const warn = (message: string) => {
    setProblem(message);
    say(message);
  };
  const { video, reads } = useCodeReader({
    onBlocked: () => warn(t.blocked),
    onRead: async (read, alive) => {
      const card = cardIn(read);
      if (card === null) {
        warn(t.other);
        return;
      }
      try {
        const me = await kids.withCard(card);
        if (alive()) onEnter(me);
        return 'stop';
      } catch (e) {
        if (alive()) warn(asApiError(e).message);
      }
    },
  });

  return (
    <div className="relative grid justify-items-center gap-4">
      {reads && (
        <video
          ref={video}
          autoPlay
          muted
          playsInline
          aria-label={t.camera}
          className="bg-kid-ink aspect-square w-[min(300px,80vw)] rounded-[30px] border-8 border-white object-cover"
        />
      )}
      <p className="max-w-[460px] rounded-3xl bg-white/90 px-5 py-3 text-[21px] font-semibold">
        {reads ? t.ask : t.byHand}
      </p>
      {problem && (
        <p role="alert" className="rounded-3xl bg-white px-5 py-3 text-[21px] font-bold">
          {problem}
        </p>
      )}
    </div>
  );
}
