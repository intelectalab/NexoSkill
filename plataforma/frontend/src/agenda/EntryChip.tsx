import type { Entry } from './api';
import { paint, short } from './look';
import { texts } from './texts';

const t = texts.calendar;

/** Una cosa dentro de su día. Se toca para verla y, si se puede, se arrastra a otro. */
export function EntryChip({
  entry: e,
  onOpen,
  onDrag,
}: {
  entry: Entry;
  onOpen: () => void;
  onDrag: (entry: Entry | null) => void;
}) {
  return (
    <button
      type="button"
      draggable={e.movable}
      onDragStart={(ev) => {
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', e.id);
        onDrag(e);
      }}
      onDragEnd={() => onDrag(null)}
      onClick={(ev) => {
        ev.stopPropagation();
        onOpen();
      }}
      title={short(e)}
      className={`text-ink relative w-full rounded-md px-1.5 py-1 text-left text-[0.8125rem] leading-tight font-semibold hover:brightness-95 ${paint[e.group]} ${
        e.draft ? 'border-muted border border-dashed' : ''
      } ${e.cancelled ? 'line-through' : ''} ${e.movable ? 'cursor-grab' : ''}`}
    >
      <span className="line-clamp-2 break-words">{short(e)}</span>
      {e.draft && <span className="text-muted block font-normal">{t.draft}</span>}
    </button>
  );
}
