import { Info, Lock } from 'lucide-react';
import { type KeyboardEvent, useState } from 'react';

import { groups as kindGroups, kinds } from '../questions/kinds';
import { useKinds } from '../questions/useKinds';
import { useSay } from '../template';
import type { Level } from '../theme/palette';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import type { ItemType } from './api';
import { icons } from './icons';
import { texts } from './texts';
import { allowedIn, gamesFor } from './world';

const t = texts.add;

const bare = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** «Añadir a la sección»: todo lo que puede llevar un curso, en sus tres grupos. */
export function AddDialog({
  section,
  level,
  frequent = [],
  taken,
  onPick,
  onGame,
  onClose,
}: {
  section: string;
  level: Level;
  /** Lo que más usa esta persona, primero. */
  frequent?: ItemType[] | undefined;
  /** El certificado va una sola vez. */
  taken: ItemType[];
  onPick: (type: ItemType) => void;
  /** Un juego o algo para explorar, sin pasar antes por el banco. Null: no puede escribir preguntas. */
  onGame?: ((kind: string) => void) | null;
  onClose: () => void;
}) {
  const say = useSay();
  const [q, setQ] = useState('');
  const can = (type: ItemType) => allowedIn(level, type) && !taken.includes(type);
  const detail = (type: ItemType) =>
    type === 'ACTIVITY' ? t.activity(Object.keys(kinds).length) : say(texts.types[type][1]);
  const wanted = bare(q.trim());
  const matches = (type: ItemType) =>
    bare(`${texts.types[type][0]} ${detail(type)} ${t.also[type] ?? ''}`).includes(wanted);

  /** De cuál se está leyendo cuándo conviene. */
  const [reading, setReading] = useState<ItemType | null>(null);
  const shut = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || reading === null) return;
    // Cierra la ayuda y no la ventana entera
    e.preventDefault();
    e.stopPropagation();
    setReading(null);
  };

  const cards = (types: ItemType[]) => (
    <ul className="grid grid-flow-dense gap-2.5 min-[480px]:grid-cols-2 sm:grid-cols-3">
      {types.map((type) => {
        const Icon = icons[type];
        return (
          <li
            key={type}
            className={`border-line has-[>:first-child:hover]:border-brand-ink relative rounded-xl border-2 ${reading === type ? 'col-span-full' : ''}`}
          >
            <button
              type="button"
              onClick={() => onPick(type)}
              className="flex min-h-full w-full items-start gap-3 rounded-xl py-3 pr-12 pl-3 text-left"
            >
              <Icon aria-hidden="true" className="text-brand-ink mt-0.5 size-5.5 shrink-0" />
              <span className="min-w-0">
                <span className="block leading-tight font-bold">{texts.types[type][0]}</span>
                <span className="text-muted block text-[0.9375rem] leading-snug">
                  {detail(type)}
                </span>
                {reading === type && (
                  <span
                    id={`cuando-${type}`}
                    role="note"
                    className="border-line mt-2 block border-t pt-2 text-[0.9375rem] leading-snug"
                  >
                    {say(t.help[type])}
                  </span>
                )}
              </span>
            </button>
            <button
              type="button"
              aria-label={t.whenTo(texts.types[type][0])}
              aria-expanded={reading === type}
              aria-controls={reading === type ? `cuando-${type}` : undefined}
              onClick={() => setReading(reading === type ? null : type)}
              className="text-muted hover:bg-soft aria-expanded:text-brand-ink absolute top-0.5 right-0.5 grid size-11 place-items-center rounded-full"
            >
              <Info aria-hidden="true" className="size-5" />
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
  const { locked } = useKinds();
  const games = onGame
    ? kindGroups
        .filter((group) => t.games.includes(group.name))
        .map((group) => ({
          name: group.name,
          kinds: Object.entries(group.kinds).filter(
            ([code, kind]) =>
              gamesFor(level, code) && bare(`${kind.name} ${kind.detail}`).includes(wanted),
          ),
        }))
        .filter((group) => group.kinds.length > 0)
    : [];
  const nothing = groups.length === 0 && games.length === 0;

  return (
    <Dialog title={t.title(section)} onClose={onClose} wide>
      <div className="grid gap-5" onKeyDown={shut}>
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
        {games.map((group) => (
          <section key={group.name} className="grid gap-2">
            <h3 className="font-bold">
              {group.name}{' '}
              <small className="text-muted ml-1 text-[0.9375rem] font-normal">{t.gameNote}</small>
            </h3>
            <ul className="grid gap-2.5 min-[480px]:grid-cols-2 sm:grid-cols-3">
              {group.kinds.map(([code, kind]) => (
                <li key={code}>
                  <button
                    type="button"
                    // Apagado se sigue encontrando con el teclado, y se lee por qué
                    aria-disabled={locked[code] === undefined ? undefined : true}
                    onClick={() => locked[code] === undefined && onGame?.(code)}
                    className={`border-line flex h-full w-full items-start gap-3 rounded-xl border-2 px-3 py-3 text-left ${locked[code] === undefined ? 'hover:border-brand-ink' : 'cursor-default border-dashed'}`}
                  >
                    <kind.icon
                      aria-hidden="true"
                      className="text-brand-ink mt-0.5 size-5.5 shrink-0"
                    />
                    <span className="min-w-0">
                      <span className="block leading-tight font-bold">{kind.name}</span>
                      <span className="text-muted block text-[0.9375rem] leading-snug">
                        {say(kind.detail)}
                      </span>
                      {locked[code] !== undefined && (
                        <span className="mt-1.5 flex items-start gap-1.5 text-[0.9375rem] leading-snug font-semibold">
                          <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                          {locked[code]}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p role="status" className={nothing ? 'text-muted' : 'sr-only'}>
          {nothing && t.nothing}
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
