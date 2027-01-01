import { texts as t } from './listTexts';

/** Una lista que no muestra todo lo dice, con cuántos hay de verdad. Si caben todos, no sale nada. */
export function Cut({
  shown,
  total,
  narrows = false,
  last = false,
}: {
  shown: number;
  /** Sin total, no se sabe que falte algo. */
  total: number | undefined;
  /** Hay un buscador o filtros con que llegar a los demás. */
  narrows?: boolean;
  /** Se ven los más recientes, no los primeros. */
  last?: boolean;
}) {
  if (total === undefined || total <= shown) return null;
  return (
    <p role="status" className="text-muted">
      {(last ? t.cutLast : t.cut)(shown, total)}
      {narrows && ` ${t.narrow}`}
    </p>
  );
}
