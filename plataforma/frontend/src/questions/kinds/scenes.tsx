import { useState } from 'react';

import { asApiError } from '../../http';
import { Notice } from '../../ui/Notice';
import { addDrawing, scenes } from '../images';
import { work } from '../workTexts';
import type { Spots } from './spots';

type Code = keyof typeof scenes;
interface Ready {
  hint: string;
  explanation: string;
  spots: Spots['spots'];
}
const spot = (name: string, x: number, y: number, r: number) => ({ name, x, y, r });

const ready: Record<Code, Ready> = {
  taller: {
    hint: 'Mira el piso, la máquina y lo que hay delante del extintor.',
    explanation:
      'El cable pelado electrocuta, el disco sin guarda corta y lanza partículas, y un extintor tapado no se alcanza a tiempo.',
    spots: [
      spot('Cable pelado en el piso', 25, 91, 9),
      spot('Disco sin guarda', 61, 46, 9),
      spot('Extintor tapado por cajas', 87, 63, 11),
    ],
  },
  almacen: {
    hint: 'Mira arriba, el piso y la salida.',
    explanation:
      'La caja mal apoyada puede caer sobre alguien, el derrame hace resbalar y la salida de emergencia tiene que estar siempre libre.',
    spots: [
      spot('Caja a punto de caer', 33, 23, 9),
      spot('Derrame en el piso', 50, 91, 12),
      spot('Salida de emergencia bloqueada', 82, 76, 14),
    ],
  },
  obra: {
    hint: 'Mira a la persona y dónde va a pisar.',
    explanation:
      'Sin casco, un golpe en la cabeza es grave; el hueco va tapado o con baranda, y los clavos salientes se retiran o se doblan.',
    spots: [
      spot('Trabajador sin casco', 26, 31, 8),
      spot('Hueco sin tapa ni baranda', 50, 86, 12),
      spot('Tabla con clavos salientes', 83.5, 88, 11),
    ],
  },
  oficina: {
    hint: 'Mira los enchufes, el piso y el archivador.',
    explanation:
      'Demasiados aparatos en una regleta la recalientan, el cable suelto hace tropezar y el cajón abierto golpea a quien pasa.',
    spots: [
      spot('Regleta sobrecargada', 17, 83, 11),
      spot('Cable suelto en el paso', 57, 91, 12),
      spot('Cajón abierto', 75, 62, 10),
    ],
  },
  cocina: {
    hint: 'Mira el piso, el borde de la mesa y la hornilla.',
    explanation:
      'El piso mojado hace resbalar, el cuchillo puede caer y el mango de la olla se engancha con la ropa.',
    spots: [
      spot('Piso mojado', 37.5, 91, 13),
      spot('Cuchillo al borde de la mesa', 9, 42, 9),
      spot('Mango de la olla hacia afuera', 66, 36, 9),
    ],
  },
};
const own = Object.values(ready).map(({ spots }) => JSON.stringify(spots));

/** Cinco lugares de trabajo con sus peligros ya marcados. Se van cuando el docente pone lo suyo. */
export function Scenes({
  value,
  onChange,
  onStem,
}: {
  value: Spots;
  onChange: (next: Spots) => void;
  onStem?: ((stem: string, about: { hint: string; explanation: string }) => void) | undefined;
}) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const blank = value.image === null && value.spots.length === 0;
  if (!blank && !own.includes(JSON.stringify(value.spots))) return null;
  const take = async (code: Code) => {
    setOpening(true);
    setError(null);
    try {
      const { url, alt } = scenes[code];
      const image = await addDrawing(`peligros-${code}`, alt, url);
      const { spots, ...about } = ready[code];
      onChange({ image, spots });
      onStem?.(work.sceneStem(work.sceneNames[code], spots.length), about);
    } catch (e) {
      setError(asApiError(e).message);
    } finally {
      setOpening(false);
    }
  };
  return (
    <div role="group" aria-label={work.scenes} className="grid gap-2">
      <p className="font-semibold">{work.scenes}</p>
      <p className="text-muted">{work.scenesHint}</p>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-3">
        {(Object.keys(scenes) as Code[]).map((code) => (
          <li key={code}>
            <button
              type="button"
              disabled={opening}
              onClick={() => void take(code)}
              className="border-line hover:border-brand-ink grid w-full gap-1 rounded-xl border-2 p-1 font-semibold"
            >
              <img src={scenes[code].url} alt="" className="aspect-[1.6] w-full rounded-lg" />
              {work.sceneNames[code]}
            </button>
          </li>
        ))}
      </ul>
      {error && <Notice>{error}</Notice>}
    </div>
  );
}
