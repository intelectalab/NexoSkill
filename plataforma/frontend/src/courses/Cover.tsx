import type { Scene } from '../questions/board/draft';
import { SceneView } from '../questions/board/SceneView';
import { NameTag } from '../ui/NameTag';
import { colorOf } from './world';

/**
 * El cuaderno del curso, con su nombre. Lleva la portada que hizo su docente o, si no hay, un forro de color con su
 * etiqueta, siempre el mismo para cada curso. En educación superior, sin portada va solo el nombre.
 */
export function Cover({
  id,
  title,
  cover = null,
  full = false,
}: {
  id: string;
  title: string;
  cover?: Scene | null | undefined;
  /** A todo el ancho en cualquier tipo de institución. */
  full?: boolean;
}) {
  if (cover)
    return (
      <span className="grid gap-3">
        <span aria-hidden="true" className={full ? 'block' : 'higher:max-w-48 block'}>
          <SceneView scene={cover} wide />
        </span>
        <span className="font-display text-xl leading-tight font-bold break-words">{title}</span>
      </span>
    );
  return (
    <span
      className={`spine higher:m-0 higher:min-h-0 higher:bg-transparent higher:p-0 higher:shadow-none higher:[&_*]:border-0 higher:[&_*]:bg-transparent higher:[&_*]:p-0 higher:[&_*]:text-ink -mx-5 -mt-5 mb-1 grid min-h-36 items-center rounded-t-[calc(var(--radius-2xl)-2px)] py-5 pr-6 pl-9 ${colorOf({ id })}`}
    >
      <NameTag title={title} />
    </span>
  );
}
