import { plain } from '../../ui/plain';
import { chipName, nameOf } from '../media/clue';
import { ChipFace, ClipButtons } from '../media/ClueView';
import { texts } from '../texts';
import type { Chip } from './define';
import type { useChips } from './useChips';

const t = texts.chips;
type Chips = ReturnType<typeof useChips>;

const look =
  'relative min-h-12 touch-none rounded-xl border-2 px-4 py-2 font-semibold break-words select-none disabled:cursor-default';

/** Las fichas que todavía no están en ningún espacio. */
export function Pool({
  chips,
  all,
  used,
  disabled,
}: {
  chips: Chips;
  all: Chip[];
  used: string[];
  disabled: boolean;
}) {
  const free = all.filter((c) => !used.includes(c.id));
  if (disabled || free.length === 0) return null;
  return (
    <div className="bg-soft grid gap-2 rounded-2xl p-4">
      {/* Los dos textos ocupan el mismo sitio: al tomar una ficha, los espacios no se mueven */}
      <p className="text-muted grid">
        <span className={`[grid-area:1/1] ${chips.held ? 'invisible' : ''}`}>{t.pickOne}</span>
        <span className={`[grid-area:1/1] ${chips.held ? '' : 'invisible'}`}>{t.placeIt}</span>
      </p>
      <ul className="flex flex-wrap gap-2">
        {free.map((c) => (
          <li key={c.id} className="flex max-w-full flex-wrap items-center gap-1">
            <button
              type="button"
              aria-pressed={chips.held === c.id}
              aria-label={c.media && chipName(all, c.id)}
              onClick={() => chips.pick(c.id)}
              {...chips.chipProps(c.id)}
              className={`${look} bg-surface max-w-full cursor-grab ${chips.held === c.id ? 'border-brand-ink' : 'border-muted'}`}
            >
              <ChipFace clue={c} />
            </button>
            <ClipButtons media={c.media} label={chipName(all, c.id)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Un espacio: vacío o con su ficha. */
export function Slot({
  chips,
  id,
  label,
  chip,
  all,
  disabled,
  inline = false,
}: {
  chips: Chips;
  id: string;
  label: string;
  chip: string | undefined;
  all: Chip[];
  disabled: boolean;
  inline?: boolean;
}) {
  const at = all.findIndex((c) => c.id === chip);
  const put = all[at];
  return (
    <span data-slot={id} className={inline ? 'inline-block max-w-full align-middle' : 'block'}>
      <button
        type="button"
        disabled={disabled}
        aria-label={`${plain(label)}: ${(put && nameOf(put, at)) || t.empty}`}
        onClick={() => chips.tapSlot(id)}
        {...(chip && !disabled ? chips.chipProps(chip) : {})}
        className={`${look} ${inline ? 'mx-1 my-1 min-w-24 max-w-full' : 'w-full'} ${
          chip
            ? 'border-brand-ink bg-surface'
            : `border-dashed ${chips.held ? 'border-brand-ink bg-soft' : 'border-muted'}`
        }`}
      >
        {put ? (
          <ChipFace clue={put} />
        ) : (
          <span className="text-muted font-normal">{inline ? '…' : t.dropHere}</span>
        )}
      </button>
      {put?.media && <ClipButtons media={put.media} label={nameOf(put, at)} />}
    </span>
  );
}
