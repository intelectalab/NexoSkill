/** Las iniciales de una persona en su círculo, para ubicarla en una lista. */
export function Avatar({ first, last }: { first: string; last: string }) {
  return (
    <span
      aria-hidden="true"
      className="bg-soft text-brand-ink grid size-10 shrink-0 place-items-center rounded-full text-[15px] font-bold uppercase"
    >
      {first.trim().charAt(0)}
      {last.trim().charAt(0)}
    </span>
  );
}
