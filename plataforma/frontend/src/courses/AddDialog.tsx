import { useState } from 'react';

import { kinds } from '../questions/kinds';
import { useSay } from '../template';
import type { Level } from '../theme/palette';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import type { ItemType } from './api';
import { icons } from './icons';
import { texts } from './texts';
import { allowedIn } from './world';

const t = texts.add;

const bare = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** «Añadir a la sección»: todo lo que puede llevar un curso, en sus tres grupos. */
export function AddDialog({
  section,
  level,
  frequent = [],
  taken,
  onPick,
  onClose,
}: {
  section: string;
  level: Level;
  /** Lo que más usa esta persona, primero. */
  frequent?: ItemType[] | undefined;
  /** El certificado va una sola vez. */
  taken: ItemType[];
  onPick: (type: ItemType) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [q, setQ] = useState('');
  const can = (type: ItemType) => allowedIn(level, type) && !taken.includes(type);
  const detail = (type: ItemType) =>
    type === 'ACTIVITY' ? t.activity(Object.keys(kinds).length) : say(texts.types[type][1]);
  const wanted = bare(q.trim());
  const matches = (type: ItemType) =>
    bare(`${texts.types[type][0]} ${detail(type)}`).includes(wanted);

  const cards = (types: ItemType[]) => (
    <ul className="grid gap-2.5 min-[480px]:grid-cols-2 sm:grid-cols-3">
      {types.map((type) => {
        const Icon = icons[type];
        return (
          <li key={type}>
            <button
              type="button"
              onClick={() => onPick(type)}
              className="border-line hover:border-brand-ink flex h-full w-full items-start gap-3 rounded-xl border-2 px-3 py-3 text-left"
            >
              <Icon aria-hidden="true" className="text-brand-ink mt-0.5 size-5.5 shrink-0" />
              <span className="min-w-0">
                <span className="block leading-tight font-bold">{texts.types[type][0]}</span>
                <span className="text-muted block text-[0.9375rem] leading-snug">
                  {detail(type)}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );

  const often = frequent.filter(can).slice(0, 4);
  const groups = texts.families
    .map((group) => ({ ...group, types: group.types.filter((type) => can(type) && matches(type)) }))
    .filter((group) => group.types.length > 0);

  return (
    <Dialog title={t.title(section)} onClose={onClose} wide>
      <div className="grid gap-5">
        {level === 'KINDER' ? (
          <p className="text-muted">{t.kinder}</p>
        ) : (
          <Field
            label={t.search}
            type="search"
            value={q}
            placeholder={t.placeholder}
            onChange={(e) => setQ(e.target.value)}
          />
        )}
        {wanted === '' && often.length > 1 && level !== 'KINDER' && (
          <section className="grid gap-2">
            <h3 className="font-bold">{t.often}</h3>
            <ul className="flex flex-wrap gap-2">
              {often.map((type) => {
                const Icon = icons[type];
                return (
                  <li key={type}>
                    <button
                      type="button"
                      aria-label={`${t.often}: ${texts.types[type][0]}`}
                      onClick={() => onPick(type)}
                      className="bg-soft flex min-h-11 items-center gap-2 rounded-full px-4 font-semibold hover:brightness-95"
                    >
                      <Icon aria-hidden="true" className="size-5" /> {texts.types[type][0]}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {groups.map((group) => (
          <section key={group.name} className="grid gap-2">
            <h3 className="font-bold">
              {group.name}{' '}
              <small className="text-muted ml-1 text-[0.9375rem] font-normal">
                {say(group.detail)}
              </small>
            </h3>
            {cards(group.types)}
          </section>
        ))}
        <p role="status" className={groups.length === 0 ? 'text-muted' : 'sr-only'}>
          {groups.length === 0 && t.nothing}
        </p>
        <button
          type="button"
          onClick={onClose}
          className="border-line hover:bg-soft rounded-button min-h-12 justify-self-start border-2 px-6 font-semibold"
        >
          {texts.cancel}
        </button>
      </div>
    </Dialog>
  );
}
