import type { Scene } from '../questions/board/draft';
import { SceneView } from '../questions/board/SceneView';
import { colorOf } from './world';

/**
 * La portada que hizo su docente. Si no hay, una franja de color con su inicial, siempre la misma para cada curso;
 * en educación superior esa no va. Solo adorna: el nombre del curso va siempre al lado.
 */
export function Cover({
  id,
  title,
  cover = null,
}: {
  id: string;
  title: string;
  cover?: Scene | null | undefined;
}) {
  if (cover)
    return (
      <div aria-hidden="true" className="higher:max-w-48">
        <SceneView scene={cover} wide />
      </div>
    );
  return (
    <span
      aria-hidden="true"
      className={`-mx-5 -mt-5 mb-1 grid h-24 place-items-center rounded-t-xl text-4xl font-bold text-white uppercase higher:hidden ${colorOf({ id })}`}
    >
      {[...title.trim()][0]}
    </span>
  );
}
