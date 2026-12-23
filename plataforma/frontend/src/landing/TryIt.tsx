import { type ReactNode, useEffect, useState } from 'react';

import { PenNote, Ring, Tick } from '../ui/Pen';
import { texts } from './texts';

const t = texts.tryIt;
const exercises = { math: NumberLine, language: Accent, kinder: Oranges };
type Subject = keyof typeof exercises;
const SUBJECTS = Object.keys(exercises) as Subject[];

/** Un ejercicio que se resuelve en la portada, corregido como en la plataforma. No guarda nada. */
export function TryIt() {
  const [subject, setSubject] = useState<Subject>('math');
  const Exercise = exercises[subject];
  // Si no, la primera corrección sale un momento con otra letra (los navegadores de prueba no tienen «fonts»)
  useEffect(() => {
    void (document.fonts as FontFaceSet | undefined)?.load(
      "1em 'Playwrite PE Variable'",
      t.math.right,
    );
  }, []);
  return (
    <section aria-label={t.label}>
      <div className="flex pl-3 @2xl:pl-7">
        {SUBJECTS.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={s === subject}
            onClick={() => setSubject(s)}
            className={`border-line -mr-px min-h-12 rounded-t-lg border border-b-0 px-3 @2xl:px-5 ${
              s === subject ? 'bg-surface relative z-1 -mb-px font-bold' : 'bg-soft hover:underline'
            }`}
          >
            {t.subjects[s]}
          </button>
        ))}
      </div>
      <div className="paper-grid border-line bg-surface shadow-soft grid min-h-96 grid-rows-[auto_1fr_auto] gap-4 rounded-sm border py-6 pr-4 pl-12 @2xl:pr-8 @2xl:pl-16">
        <Exercise key={subject} />
      </div>
    </section>
  );
}

/** Lo escrito tapa la cuadrícula para que se lea. */
function Sheet({ ask, note, children }: { ask: string; note: string | null; children: ReactNode }) {
  return (
    <>
      <h2 className="bg-surface -ml-2 justify-self-start px-2 py-1 text-2xl font-bold">{ask}</h2>
      <div className="self-center">{children}</div>
      <div role="status" className="min-h-14">
        {note && (
          <div className="bg-surface -ml-2 inline-block px-2">
            <PenNote>{note}</PenNote>
          </div>
        )}
      </div>
    </>
  );
}

const PARTS = 8;
const RIGHT = 6;

function NumberLine() {
  const [chosen, setChosen] = useState<number | null>(null);
  const m = t.math;
  const note =
    chosen === null ? null : chosen === RIGHT ? m.right : chosen < RIGHT ? m.less : m.more;
  return (
    <Sheet ask={m.ask} note={note}>
      <div className="bg-surface relative flex">
        <span className="bg-ink absolute inset-x-0 top-1/2 h-0.75 -translate-y-1/2" />
        {Array.from({ length: PARTS + 1 }, (_, i) => (
          <button
            key={i}
            type="button"
            aria-label={m.mark(i)}
            aria-pressed={chosen === i}
            onClick={() => setChosen(i)}
            className="group relative grid h-32 flex-1 place-items-center"
          >
            <span
              className={`bg-ink group-hover:bg-brand-ink w-0.75 group-hover:w-1.5 ${i % (PARTS / 2) === 0 ? 'h-11' : 'h-6'}`}
            />
            {chosen === i && (
              <>
                <span className="bg-ink absolute size-4 rounded-full" />
                <span className="absolute top-0">
                  <Tick wrong={i !== RIGHT} />
                </span>
              </>
            )}
            {i % PARTS === 0 && <span className="absolute bottom-0 text-xl">{i / PARTS}</span>}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function Accent() {
  const [chosen, setChosen] = useState<number | null>(null);
  const l = t.language;
  const right = chosen === l.wrongWord;
  return (
    <Sheet
      ask={l.ask}
      note={chosen === null ? null : right ? l.right : l.other(l.words[chosen] ?? '')}
    >
      <p className="bg-surface -ml-2 flex flex-wrap gap-x-1 gap-y-3 py-2 text-2xl @2xl:text-3xl">
        {l.words.map((word, i) => {
          const fixed = right && i === chosen;
          return (
            <button
              key={i}
              type="button"
              onClick={() => setChosen(i)}
              className="hover:bg-soft min-h-11 rounded-sm px-1"
            >
              {fixed ? <Ring>{l.fixed}</Ring> : word}
            </button>
          );
        })}
      </p>
    </Sheet>
  );
}

const ORANGES = 5;

function Oranges() {
  const [chosen, setChosen] = useState<number | null>(null);
  const k = t.kinder;
  return (
    <Sheet ask={k.ask} note={chosen === null ? null : chosen === ORANGES ? k.right : k.other}>
      <div className="grid justify-items-start gap-5">
        <div role="img" aria-label={k.picture} className="bg-surface flex flex-wrap gap-3 p-2">
          {Array.from({ length: ORANGES }, (_, i) => (
            <svg key={i} viewBox="0 0 58 58" className="h-14 w-14">
              <circle cx="29" cy="34" r="22" className="fill-orange" />
              <path d="M29 13c1-7 7-10 15-9-1 7-7 11-15 9Z" className="fill-world-4" />
              <path
                d="M16 30c1-5 4-8 8-9"
                className="stroke-label fill-none stroke-4 opacity-60"
                strokeLinecap="round"
              />
            </svg>
          ))}
        </div>
        <div className="flex gap-4">
          {[ORANGES - 1, ORANGES, ORANGES + 1].map((n) => {
            const number = (
              <span className="border-ink bg-surface group-hover:bg-soft font-display grid size-16 place-items-center rounded-full border-2 text-3xl font-bold">
                {n}
              </span>
            );
            return (
              <button
                key={n}
                type="button"
                className="group rounded-full"
                onClick={() => setChosen(n)}
              >
                {chosen === n && n === ORANGES ? <Ring>{number}</Ring> : number}
              </button>
            );
          })}
        </div>
      </div>
    </Sheet>
  );
}
