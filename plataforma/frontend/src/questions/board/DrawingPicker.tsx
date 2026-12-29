import { useState } from 'react';

import { levelOfStudents } from '../../theme/level';
import { Button } from '../../ui/Button';
import { texts } from '../texts';
import { drawing, drawingsBeyond, drawingsFor } from './catalog';

/** Para elegir un dibujo: primero los que van con la edad de sus alumnos, y los demás con un botón. */
export function DrawingPicker({
  value,
  onPick,
}: {
  value: string | null;
  onPick: (code: string) => void;
}) {
  const level = levelOfStudents();
  const others = drawingsBeyond(level);
  // Si el elegido es de los otros, se ven todos desde el principio
  const [all, setAll] = useState(() => others.some((g) => value !== null && value in g.drawings));
  return (
    <div className="grid max-h-80 gap-4 overflow-y-auto p-1">
      {[...drawingsFor(level), ...(all ? others : [])].map(({ name, drawings }) => (
        <div key={name} role="group" aria-label={name} className="grid gap-2">
          <p className="text-muted font-semibold">{name}</p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(4rem,1fr))] gap-2">
            {Object.keys(drawings).map((code) => (
              <button
                key={code}
                type="button"
                aria-label={drawings[code]}
                title={drawings[code]}
                aria-pressed={value === code}
                onClick={() => onPick(code)}
                className="border-line hover:border-brand-ink aria-pressed:border-brand-ink aria-pressed:bg-brand rounded-xl border-4 bg-white p-1"
              >
                <img src={drawing(code).url} alt="" className="w-full rounded-lg bg-white" />
              </button>
            ))}
          </div>
        </div>
      ))}
      {!all && others.length > 0 && (
        <Button look="plain" className="justify-self-start" onClick={() => setAll(true)}>
          {texts.board.allDrawings}
        </Button>
      )}
    </div>
  );
}
