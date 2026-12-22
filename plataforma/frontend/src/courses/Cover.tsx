const worlds = ['bg-world-1', 'bg-world-2', 'bg-world-3', 'bg-world-4', 'bg-world-5'];

/** La franja de color de un curso, con su inicial: siempre la misma para cada uno. En educación superior no va. */
export function Cover({ id, title }: { id: string; title: string }) {
  const at = [...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7);
  return (
    <span
      aria-hidden="true"
      className={`-mx-5 -mt-5 mb-1 grid h-24 place-items-center rounded-t-xl text-4xl font-bold text-white uppercase higher:hidden ${worlds[at % worlds.length] ?? ''}`}
    >
      {[...title.trim()][0]}
    </span>
  );
}
