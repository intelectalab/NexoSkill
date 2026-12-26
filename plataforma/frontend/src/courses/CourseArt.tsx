import { drawing } from '../questions/board/catalog';
import type { Scene } from '../questions/board/draft';
import { SceneView } from '../questions/board/SceneView';
import { Credit } from '../questions/Picture';
import { colorOf, drawingOf } from './world';

export interface ArtOf {
  id: string;
  cover?: Scene | null | undefined;
  drawing?: string | null | undefined;
  world?: number | null | undefined;
}

/**
 * La imagen de un curso, a 16 por 9: la que eligió su docente o, si no hay, un dibujo de la biblioteca sobre el color
 * del curso. La misma en la tarjeta, la cabecera y el catálogo. Quien la usa ya dice el nombre del curso.
 */
export function CourseArt({ course, className = '' }: { course: ArtOf; className?: string }) {
  return (
    <span aria-hidden="true" className={`relative block overflow-hidden ${className}`}>
      {course.cover ? (
        <span inert className="block [&_*]:max-w-none [&_[role=group]]:rounded-none">
          <SceneView scene={course.cover} wide mini />
        </span>
      ) : (
        <span className={`block aspect-video ${colorOf(course)}`}>
          <span className="absolute -top-1/4 -right-[8%] aspect-square w-[42%] rounded-full bg-white/15" />
          <span className="absolute -bottom-[35%] -left-[8%] aspect-square w-[36%] rounded-full bg-black/15" />
          <span className="absolute top-1/2 left-1/2 grid h-[64%] w-[36%] -translate-1/2 place-items-center rounded-full bg-white">
            <img
              src={drawing(drawingOf(course)).url}
              alt=""
              draggable={false}
              className="absolute top-[14%] left-[14%] size-[72%]"
            />
          </span>
        </span>
      )}
    </span>
  );
}

/** El autor de las fotos ajenas que lleva la portada. Va fuera de ella para que se lea. */
export function ArtCredit({ course: { cover } }: { course: ArtOf }) {
  const images = [cover?.image, ...(cover?.elements ?? []).map((e) => e.image)].filter(
    (x) => x != null && x.license !== 'OWN',
  );
  return [...new Map(images.map((x) => [x?.id, x])).values()].map(
    (x) => x && <Credit key={x.id} image={x} plain />,
  );
}
