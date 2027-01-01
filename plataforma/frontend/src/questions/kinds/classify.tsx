import { FolderTree, ImagePlus, X } from 'lucide-react';
import { Fragment } from 'react';

import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { TextArea } from '../../ui/TextArea';
import { chipName, type Clue } from '../media/clue';
import { ClueField, mediaErrorOf } from '../media/ClueField';
import { ChipFace, ChipOf, ClipButtons, Owed } from '../media/ClueView';
import { texts } from '../texts';
import { Pool } from './chips';
import { type Chip, define, removeAt, replaceAt, type Written } from './define';
import { Rows } from './rows';
import { useChips } from './useChips';

const t = texts.classify;

interface Group {
  name: string;
  /** Primero los de puro texto, que se escriben juntos; después los que llevan imagen, audio o video. */
  items: Written[];
}
const plainOf = (items: Written[]) => items.filter((x) => typeof x === 'string');
const richOf = (items: Written[]): Clue[] => items.filter((x) => typeof x === 'object');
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
              rows={Math.max(3, plainOf(row.items).length)}
              value={plainOf(row.items).join('\n')}
              onChange={(e) =>
                set({
                  items: [
                    ...(e.target.value === '' ? [] : e.target.value.split('\n')),
                    ...richOf(row.items),
                  ],
                })
              }
              error={
                errors[`${prefix}items`] ??
                plainOf(row.items)
                  .map((_, j) => errors[`${prefix}items.${String(j)}`])
                  .find((x) => x !== undefined)
              }
            />
            {richOf(row.items).map((item, j) => {
              const first = plainOf(row.items);
              const at = `${prefix}items.${String(first.length + j)}`;
              const put = (rich: Clue[]) => set({ items: [...first, ...rich] });
              return (
                <div key={j} className="border-line flex items-start gap-2 rounded-xl border p-3">
                  <div className="min-w-0 flex-1">
                    <ClueField
                      label={t.withMedia(j + 1)}
                      value={item}
                      answer={row.name}
                      maxLength={120}
                      onChange={(next) => put(replaceAt(richOf(row.items), j, next))}
                      error={errors[at]}
                      mediaError={mediaErrorOf(errors, `${at}.media`)}
                    />
                  </div>
                  <button
                    type="button"
                    aria-label={t.takeOut(j + 1)}
                    onClick={() => put(removeAt(richOf(row.items), j))}
                    className="hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full"
                  >
                    <X aria-hidden="true" className="size-5" />
                  </button>
                </div>
              );
            })}
            {row.items.length < 8 && (
              <Button
                look="plain"
                className="justify-self-start"
                onClick={() => set({ items: [...row.items, { text: '' }] })}
              >
                <ImagePlus aria-hidden="true" className="mr-1 -ml-1 inline size-5" /> {t.addMedia}
              </Button>
            )}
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
                  <li key={c.id} className="flex max-w-full flex-wrap items-center gap-1">
                    <button
                      type="button"
                      disabled={disabled}
                      aria-label={`${chipName(prompt.items, c.id)}, ${group.text}`}
                      onClick={() => chips.tapSlot(chips.held ? group.id : `${group.id}|${c.id}`)}
                      {...(disabled ? {} : chips.chipProps(c.id))}
                      className="border-brand-ink bg-surface relative min-h-12 max-w-full touch-none rounded-xl border-2 px-4 py-2 font-semibold break-words select-none"
                    >
                      <ChipFace clue={c} />
                    </button>
                    <ClipButtons media={c.media} label={chipName(prompt.items, c.id)} />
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
        <Owed images={prompt.items.map((c) => c.media?.image)} />
      </div>
    );
  },
  ready: (prompt, value) => prompt.items.every((c) => c.id in value.groups),
  Solution: ({ prompt, solution }) => (
    <ul className="grid gap-1">
      {prompt.groups.map((g) => (
        <li key={g.id}>
          <strong>{g.text}:</strong>{' '}
          {inGroup(prompt.items, solution.groups, g.id).map((c, i) => (
            <Fragment key={c.id}>
              {i > 0 && ', '}
              {c.media ? <ChipOf chips={prompt.items} id={c.id} /> : c.text}
            </Fragment>
          ))}
        </li>
      ))}
    </ul>
  ),
});
