import { texts } from './texts';

/** Una barra de 0 a 100, con el dato escrito al lado. */
export function Level({ percent }: { percent: number }) {
  return (
    <span aria-hidden="true" className="bg-soft block h-3 overflow-hidden rounded-full">
      <span
        className="bg-brand block h-full rounded-full"
        style={{ width: `${String(percent)}%` }}
      />
    </span>
  );
}

export function Names({ label, list }: { label: string; list: string[] }) {
  return (
    <section className="grid content-start gap-1">
      <h3 className="text-lg font-bold">
        {label} ({list.length})
      </h3>
      {list.length === 0 ? (
        <p className="text-muted">{texts.report.nobody}</p>
      ) : (
        <ul className="grid gap-1">
          {list.map((name, i) => (
            <li key={`${name}${String(i)}`} className="break-words">
              {name}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
