import { Check, Trophy, X } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';

import type { Chip } from '../questions/kinds/define';
import { toneOf, useFace } from '../questions/presentation';
import { texts as questionTexts } from '../questions/texts';
import { WithFormulas } from '../ui/RichText';
import type { Closed, Game, Question, Top } from './api';
import { texts as t } from './texts';

/** La hora del servidor, según lo que este equipo se adelanta o se atrasa. */
function useServerTime(ahead: number, running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, [running]);
  return now + ahead;
}

/** La cuenta regresiva y, después, el tiempo que queda. Lo que se responde va adentro: antes de abrir no se ve. */
export function Clock({
  game,
  ahead,
  big = false,
  ready = t.ready,
  waiting = false,
  children,
}: {
  game: Pick<Game, 'opens' | 'closes'>;
  ahead: number;
  big?: boolean;
  ready?: string;
  /** La pregunta todavía no llega: sigue la cuenta. */
  waiting?: boolean;
  children: (open: boolean) => ReactNode;
}) {
  const { opens, closes } = game;
  const now = useServerTime(ahead, opens !== null);
  if (opens === null || closes === null) return children(false);
  if (waiting || now < opens)
    return (
      <div role="status" className="grid flex-1 place-content-center gap-3 py-10 text-center">
        <p className="text-2xl font-bold sm:text-3xl">{ready}</p>
        <p aria-hidden="true" className="text-brand-ink text-8xl font-bold tabular-nums">
          {Math.max(1, Math.ceil((opens - now) / 1000))}
        </p>
      </div>
    );
  const left = Math.max(0, closes - now);
  const seconds = Math.ceil(left / 1000);
  const hurry = seconds <= 5;
  return (
    <>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="bg-soft h-3 flex-1 overflow-hidden rounded-full">
          <span
            className={`block h-full rounded-full transition-[width] duration-200 ease-linear ${hurry ? 'bg-bad' : 'bg-brand'}`}
            style={{ width: `${String((100 * left) / Math.max(1, closes - opens))}%` }}
          />
        </span>
        <span
          role="timer"
          aria-label={t.left(seconds)}
          className={`min-w-10 text-right font-bold tabular-nums ${big ? 'text-4xl sm:text-5xl' : 'text-2xl'} ${hurry ? 'text-bad' : ''}`}
        >
          {seconds}
        </span>
      </div>
      {children(left > 0)}
    </>
  );
}

export interface Tile {
  id: string;
  text: string;
  letter: string;
}

/** Las opciones como fichas: las de la pregunta, o «Verdadero» y «Falso» si hay una sola afirmación. Null: son varias afirmaciones. */
export function tilesOf({ kind, prompt }: Question): Tile[] | null {
  if (kind === 'tf') {
    const [only, ...more] = (prompt as unknown as { statements: Chip[] }).statements;
    if (!only || more.length > 0) return null;
    return [
      { id: `${only.id}:1`, text: questionTexts.tf.true, letter: 'V' },
      { id: `${only.id}:0`, text: questionTexts.tf.false, letter: 'F' },
    ];
  }
  return (prompt as unknown as { options: Chip[] }).options.map((o, i) => ({
    ...o,
    letter: String.fromCharCode(65 + i),
  }));
}

/** Cuáles de esas fichas son las correctas. */
export function rightOf(solution: Closed | null): string[] {
  const { selected = [], values = {} } = (solution?.solution ?? {}) as {
    selected?: string | string[];
    values?: Record<string, boolean>;
  };
  return [
    ...(Array.isArray(selected) ? selected : [selected]),
    ...Object.entries(values).map(([id, value]) => `${id}:${value ? '1' : '0'}`),
  ];
}

export function Tiles({
  tiles,
  chosen = [],
  right,
  counts,
  big = false,
  disabled = false,
  many = false,
  onPick,
}: {
  tiles: Tile[];
  chosen?: string[];
  /** Cuáles eran, cuando la pregunta ya cerró. */
  right?: string[] | undefined;
  counts?: Record<string, number> | null;
  big?: boolean;
  disabled?: boolean;
  many?: boolean;
  /** Sin esto solo se miran, como en el proyector. */
  onPick?: (id: string) => void;
}) {
  const Box = onPick ? 'button' : 'div';
  // Cada opción se reconoce por su color y también por su letra
  const { base, tone } = useFace();
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {tiles.map(({ id, text, letter }, i) => {
        const good = right?.includes(id);
        const picked = chosen.includes(id);
        const { box, badge } = toneOf(tone, i);
        const dim = right !== undefined ? !good : chosen.length > 0 && !picked;
        return (
          <li key={id} className="grid min-w-0">
            <Box
              {...(onPick && {
                type: 'button' as const,
                disabled,
                onClick: () => onPick(id),
                ...(many ? { 'aria-pressed': picked } : {}),
              })}
              className={`${box} flex min-w-0 items-center gap-3 rounded-2xl border-2 p-4 text-left font-bold ${big ? 'min-h-20 text-2xl sm:min-h-28 sm:text-3xl' : 'min-h-18 text-lg sm:min-h-24 sm:text-xl'} ${dim ? (base === 'CONTRAST' ? 'border-dashed' : 'opacity-60') : ''} ${picked || good ? 'ring-ink ring-offset-page ring-4 ring-offset-2' : ''} ${onPick ? 'enabled:cursor-pointer enabled:hover:brightness-110 enabled:active:translate-y-px' : ''}`}
            >
              <span
                aria-hidden="true"
                className={`grid size-10 shrink-0 place-items-center rounded-lg text-xl ${badge}`}
              >
                {picked && many && right === undefined ? <Check className="size-6" /> : letter}
              </span>
              <span className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden break-words">
                <WithFormulas text={text} />
              </span>
              {right !== undefined && counts && (
                <span className="shrink-0 tabular-nums">
                  <span aria-hidden="true">{counts[id] ?? 0}</span>
                  <span className="sr-only">{t.host.chose(counts[id] ?? 0)}</span>
                </span>
              )}
              {right !== undefined &&
                (good ? (
                  <Check aria-label={t.host.right} className="size-8 shrink-0" strokeWidth={3} />
                ) : (
                  <X aria-hidden="true" className="size-6 shrink-0" />
                ))}
            </Box>
          </li>
        );
      })}
    </ul>
  );
}

/** Los primeros. Nunca la lista entera: a nadie se le muestra que va último. */
export function Table({ top, big = false }: { top: Top[]; big?: boolean }) {
  return (
    <section className="grid content-start gap-2.5">
      <h2 className={`font-bold ${big ? 'text-3xl' : 'text-xl'}`}>{t.top}</h2>
      {top.length === 0 ? (
        <p className="text-muted">{t.nobody}</p>
      ) : (
        <ol className={`grid gap-2 ${big ? 'text-2xl' : 'text-lg'}`}>
          {top.map(({ place, name, points, me }) => (
            <li
              key={place}
              className={`border-line bg-surface flex items-center gap-3 rounded-xl border px-4 py-2.5 ${me ? 'border-brand-ink border-2' : ''}`}
            >
              <span className="bg-soft grid size-9 shrink-0 place-items-center rounded-full font-bold tabular-nums">
                {place}
              </span>
              <span className="min-w-0 flex-1 font-bold break-words">
                {name}
                {me && <span className="text-muted font-normal"> · {t.you}</span>}
              </span>
              <span className="font-bold tabular-nums">{points}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

const steps = [
  { place: 2, box: 'min-h-28 bg-soft' },
  { place: 1, box: 'min-h-40 bg-accent text-on-accent' },
  { place: 3, box: 'min-h-20 bg-soft' },
];

/** Los tres primeros, con el primero al medio y más alto. */
export function Podium({ top, big = false }: { top: Top[]; big?: boolean }) {
  if (top.length === 0) return <p className="text-muted text-lg">{t.nobody}</p>;
  return (
    <section className="grid gap-4">
      <h2 className="sr-only">{t.podium}</h2>
      <ol className="mx-auto grid w-full max-w-3xl grid-cols-3 items-end gap-2 sm:gap-4">
        {steps.map(({ place, box }) => {
          const one = top.find((row) => row.place === place);
          return (
            <li key={place} className="grid min-w-0 justify-items-center gap-2 text-center">
              {one && (
                <>
                  <span
                    className={`w-full font-bold break-words ${big ? 'text-2xl sm:text-4xl' : 'text-lg sm:text-2xl'}`}
                  >
                    {one.name}
                    {one.me && <span className="text-muted block text-base">{t.you}</span>}
                  </span>
                  <span
                    className={`grid w-full content-center justify-items-center gap-1 rounded-t-2xl p-2 ${box}`}
                  >
                    {place === 1 && <Trophy aria-hidden="true" className="size-8" />}
                    <span className="text-3xl font-bold" aria-label={t.place(place)}>
                      {place}
                    </span>
                    <span className="tabular-nums">{t.points(one.points)}</span>
                  </span>
                </>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
