/** Las iniciales de una persona en su círculo, para ubicarla en una lista. */
export function Avatar({
  first,
  last,
  large = false,
}: {
  first: string;
  last: string;
  large?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={`bg-soft text-brand-ink grid shrink-0 place-items-center rounded-full font-bold uppercase ${large ? 'size-16 text-xl' : 'size-10 text-[0.9375rem]'}`}
    >
      {first.trim().charAt(0)}
      {last.trim().charAt(0)}
    </span>
  );
}
