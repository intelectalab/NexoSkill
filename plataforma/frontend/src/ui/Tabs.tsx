import { tabLook, tabRow } from './tab';

/** Una fila de pestañas: el nombre de cada una sale de `names`. */
export function Tabs<K extends string>({
  label,
  names,
  now,
  onPick,
}: {
  label: string;
  names: Record<K, string>;
  now: K;
  onPick: (key: K) => void;
}) {
  return (
    <div role="tablist" aria-label={label} className={tabRow}>
      {(Object.keys(names) as K[]).map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={now === key}
          onClick={() => onPick(key)}
          className={tabLook(now === key)}
        >
          {names[key]}
        </button>
      ))}
    </div>
  );
}
