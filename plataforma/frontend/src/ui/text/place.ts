import { createContext } from 'react';

import { currentPath, hrefOf } from '../../router';
import type { ImageBlock } from './read';

/** De dónde se piden los archivos de un texto. La página pública y la administración usan su propia dirección. */
export const TextFiles = createContext('/api/v1/text-files/');

/** Los que sube el equipo de NexoSkill, para su blog y sus respuestas, empiezan con «s-». Un audio enlazado ya es una dirección. */
export const fileUrl = (base: string, id: string) =>
  id.startsWith('https://')
    ? id
    : hrefOf(id.startsWith('s-') ? `/api/v1/site/files/${id.slice(2)}` : `${base}${id}`);

/** Las partes del curso donde se escribe, para enlazarlas. Fuera de un curso, ninguna. */
export const TextCourse = createContext<{ id: string; title: string }[]>([]);

/** Un enlace «curso:…» lleva a otra parte del curso que se está viendo. */
export function coursePart(to: string): string | null {
  const course = /^\/cursos\/([0-9a-f-]{36})(?:\/|$)/.exec(currentPath())?.[1];
  return course === undefined ? null : `/cursos/${course}/${to.slice('curso:'.length)}`;
}

export const widths: Record<ImageBlock['size'], string> = {
  chica: 'max-w-48',
  mediana: 'max-w-96',
  grande: 'max-w-full',
};
/** A los lados, con el texto al costado. En el celular, siempre sola en su renglón. */
export const places: Record<ImageBlock['place'], string> = {
  izquierda: 'mx-auto sm:float-left sm:mr-5 sm:mb-2',
  centro: 'mx-auto',
  derecha: 'mx-auto sm:float-right sm:ml-5 sm:mb-2',
};
