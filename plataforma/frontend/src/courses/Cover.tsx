import { colorOf } from './world';

/** La franja de color de un curso, con su inicial: siempre la misma para cada uno. En educación superior no va. */
export function Cover({ id, title }: { id: string; title: string }) {
  return (
    <span
      aria-hidden="true"
      className={`-mx-5 -mt-5 mb-1 grid h-24 place-items-center rounded-t-xl text-4xl font-bold text-white uppercase higher:hidden ${colorOf({ id })}`}
    >
      {[...title.trim()][0]}
    </span>
  );
}
