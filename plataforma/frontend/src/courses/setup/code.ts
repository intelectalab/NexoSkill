import { useEffect, useState } from 'react';

import { courses } from '../api';

const SMALL = 'de del la las el los y e o u a en con para por un una al'.split(' ');
const MOST = 30;

/** El código que se propone para un nombre: «Matemática 3A» es MAT-3A. Vacío si no hay con qué armarlo. */
export function codeOf(title: string): string {
  const words = title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    // «3.º A» y «3 A» son la sección 3A
    .replace(/(\d+)\s*[.°ºª]*\s*([a-z])(?![a-z0-9])/g, '$1$2')
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== '' && !SMALL.includes(word));
  const named = words.filter((word) => !/\d/.test(word)).slice(0, 2);
  const numbered = words.filter((word) => /\d/.test(word)).slice(0, 2);
  return words
    .filter((word) => named.includes(word) || numbered.includes(word))
    .map((word) => (numbered.includes(word) ? word.slice(0, 6) : word.slice(0, 3)))
    .slice(0, 4)
    .join('-')
    .toUpperCase()
    .slice(0, MOST);
}

const PAUSE = 250;

export interface Code {
  /** Lo que se muestra y se envía. */
  value: string;
  /** Lo escribió la persona: ya no cambia solo. */
  own: boolean;
  /** Otro curso ya lo usa, y uno parecido que está libre. */
  taken: string | null;
  write: (value: string) => void;
}

/** El código de un curso: se propone mientras se escribe el nombre y avisa en el acto si otro curso ya lo usa. */
export function useCode(
  title: string,
  {
    except,
    written = null,
    off = false,
  }: { except?: string; written?: string | null; off?: boolean } = {},
): Code {
  const [typed, setTyped] = useState<string | null>(null);
  const mine = typed ?? written;
  const asked = (mine ?? codeOf(title)).trim();
  const [found, setFound] = useState<{ code: string; free: string | null } | null>(null);
  useEffect(() => {
    if (off || asked === '') return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      courses.code(asked, except, controller.signal).then(
        ({ free }) => setFound({ code: asked, free }),
        // Sin respuesta no se avisa: al guardar se comprueba otra vez
        () => undefined,
      );
    }, PAUSE);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [asked, except, off]);
  const free = found?.code === asked ? found.free : null;
  return {
    value: mine ?? free ?? asked,
    own: mine !== null,
    taken: mine === null ? null : free,
    write: setTyped,
  };
}
