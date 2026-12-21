import { FolderTree } from 'lucide-react';

import { Field } from '../../ui/Field';
import { TextArea } from '../../ui/TextArea';
import { texts } from '../texts';
import { Pool } from './chips';
import { type Chip, define, removeAt, replaceAt } from './define';
import { Rows } from './rows';
import { useChips } from './useChips';

const t = texts.classify;

interface Group {
  name: string;
  items: string[];
}
interface Prompt {
  groups: Chip[];
  items: Chip[];
}
/** De cada elemento, su grupo. */
interface Groups {
  groups: Record<string, string>;
}
const blank: Group = { name: '', items: [] };
const inGroup = (items: Chip[], groups: Record<string, string>, id: string) =>
  items.filter((c) => groups[c.id] === id);

export const classify = define<{ groups: Group[] }, Prompt, Groups, Groups>({
  name: 'Clasificar',
  detail: 'Llevar cada elemento a su grupo',
  icon: FolderTree,
  empty: { groups: [blank, blank] },
  stemHint: 'Por ejemplo: «Lleva cada animal a su grupo».',
  sample: {
    stem: 'Lleva cada animal a su grupo.',
    hint: 'Los mamíferos toman leche al nacer.',
    explanation: 'El delfín y el murciélago son mamíferos, aunque uno nade y el otro vuele.',
    content: {
      groups: [
        { name: 'Mamíferos', items: ['Delfín', 'Murciélago', 'Vicuña'] },
        { name: 'Aves', items: ['Pingüino', 'Colibrí'] },
        { name: 'Reptiles', items: ['Tortuga', 'Iguana'] },
      ],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <Rows
      label={t.label}
      hint={t.hint}
      error={errors.groups}
      count={value.groups.length}
      min={2}
      max={5}
      add={t.add}
      onAdd={() => onChange({ groups: [...value.groups, blank] })}
      onRemove={(i) => onChange({ groups: removeAt(value.groups, i) })}
    >
      {(i) => {
        const row = value.groups[i] ?? blank;
        const prefix = `groups.${String(i)}.`;
        const set = (change: Partial<Group>) =>
          onChange({ groups: replaceAt(value.groups, i, { ...row, ...change }) });
        return (
          <>
            <Field
              label={t.group(i + 1)}
              value={row.name}
              maxLength={60}
              onChange={(e) => set({ name: e.target.value })}
              error={errors[`${prefix}name`]}
            />
            <TextArea
              label={`${t.items} (${t.group(i + 1).toLowerCase()})`}
              rows={Math.max(3, row.items.length)}
              value={row.items.join('\n')}
              onChange={(e) =>
                set({ items: e.target.value === '' ? [] : e.target.value.split('\n') })
              }
              error={
                errors[`${prefix}items`] ??
                Object.entries(errors).find(([name]) => name.startsWith(`${prefix}items.`))?.[1]
              }
            />
          </>
        );
      }}
    </Rows>
  ),
  Answer: function Answer({ prompt, value, onChange, disabled }) {
    const groups = value?.groups ?? {};
    // useChips guarda una ficha por espacio; aquí cada ficha que ya está en un grupo ocupa «grupo|ficha»
    const chips = useChips(
      Object.fromEntries(Object.entries(groups).map(([chip, group]) => [`${group}|${chip}`, chip])),
      (next) =>
        onChange({
          groups: Object.fromEntries(
            Object.entries(next).map(([slot, chip]) => [chip, slot.split('|')[0] ?? '']),
          ),
        }),
    );
    return (
      <div className="grid gap-4">
        <Pool chips={chips} all={prompt.items} used={Object.keys(groups)} disabled={disabled} />
        <ul className="grid gap-4 sm:grid-cols-2">
          {prompt.groups.map((group) => (
            <li
              key={group.id}
              data-slot={group.id}
              className={`grid content-start gap-3 rounded-2xl border-2 p-4 ${chips.held ? 'border-brand-ink bg-soft' : 'border-line'}`}
            >
              <p className="font-bold break-words">{group.text}</p>
              <ul className="flex flex-wrap gap-2 empty:hidden">
                {inGroup(prompt.items, groups, group.id).map((c) => (
                  <li key={c.id} className="max-w-full">
                    <button
                      type="button"
                      disabled={disabled}
                      aria-label={`${c.text}, ${group.text}`}
                      onClick={() => chips.tapSlot(chips.held ? group.id : `${group.id}|${c.id}`)}
                      {...(disabled ? {} : chips.chipProps(c.id))}
                      className="border-brand-ink bg-surface relative min-h-12 max-w-full touch-none rounded-xl border-2 px-4 py-2 font-semibold break-words select-none"
                    >
                      {c.text}
                    </button>
                  </li>
                ))}
              </ul>
              {!disabled && (
                <button
                  type="button"
                  aria-label={`${t.put}: ${group.text}`}
                  onClick={() => chips.tapSlot(group.id)}
                  className={`min-h-12 rounded-xl border-2 border-dashed px-4 ${chips.held ? 'border-brand-ink font-semibold' : 'text-muted border-muted'}`}
                >
                  {t.put}
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    );
  },
  ready: (prompt, value) => prompt.items.every((c) => c.id in value.groups),
  Solution: ({ prompt, solution }) => (
    <ul className="grid gap-1">
      {prompt.groups.map((g) => (
        <li key={g.id}>
          <strong>{g.text}:</strong>{' '}
          {inGroup(prompt.items, solution.groups, g.id)
            .map((c) => c.text)
            .join(', ')}
        </li>
      ))}
    </ul>
  ),
});
