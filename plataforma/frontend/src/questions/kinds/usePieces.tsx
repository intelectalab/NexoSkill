import { Lightbulb } from 'lucide-react';
import { useContext, useRef, useState } from 'react';

import { RichText } from '../../ui/RichText';
import type { PieceTold } from '../api';
import { SaidText } from '../media/SaidText';
import { ring } from '../sounding';
import { StageContext } from '../stage';
import { texts } from '../texts';

const t = texts.pieces;

type Told = NonNullable<PieceTold> & { piece: string };

/**
 * Cómo quedó cada pieza al colocarla o tocarla. Lo dice el servidor, y solo donde se corrige al momento; en lo demás suena
 * igual para todas y se sabe al comprobar o al entregar.
 */
export function usePieces(silent: boolean | undefined) {
  const { piece: ask } = useContext(StageContext);
  const [told, setTold] = useState<Told | null>(null);
  /** Lo que llega tarde, de una que ya se movió, no se muestra. */
  const turn = useRef(0);

  const place = (piece: string, to: string) => {
    const mine = ++turn.current;
    setTold(null);
    if (!ask) {
      ring('pop', silent);
      return;
    }
    ask(piece, to)
      // Sin red se juega igual: se corrige al comprobar
      .catch(() => null)
      .then((next) => {
        ring(next === null ? 'pop' : next.right ? 'right' : 'almost', silent);
        if (next !== null && mine === turn.current) setTold({ ...next, piece });
      });
  };
  const clear = () => {
    turn.current++;
    setTold(null);
  };
  return { told, place, clear };
}

/** Debajo de la lámina: si iba ahí y, si no, la retroalimentación de esa pieza. */
export function PieceNote({ told, name }: { told: Told | null; name: string }) {
  return (
    <div role="status" className="empty:hidden">
      {told?.right === true && <p className="text-ok font-semibold">{t.right(name)}</p>}
      {told?.right === false && (
        <div className="bg-warn-soft grid gap-3 rounded-2xl p-4">
          <p className="text-warn font-bold">{t.wrong(name)}</p>
          <SaidText text={told.feedback} />
          {told.hint !== '' && (
            <div className="flex items-start gap-2">
              <Lightbulb aria-hidden="true" className="text-warn mt-1 size-5 shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold">{texts.player.hint}</p>
                <RichText text={told.hint} />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
