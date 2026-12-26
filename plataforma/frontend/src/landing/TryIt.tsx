import { useState } from 'react';

import { pages } from './pages';
import { H2, Label, More } from './parts';
import { texts } from './texts';

const t = texts.tryIt;

/** Un reto corto que se responde sin cuenta. No guarda nada. */
export function TryIt({ kinds }: { kinds: number }) {
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const one = t.list[index];
  if (!one) return null;
  const right = answer === one.right;
  return (
    <div className="grid items-center gap-x-16 gap-y-8 @[820px]:grid-cols-2">
      <div>
        <Label>{t.label}</Label>
        <h2 className={`${H2} max-w-[18ch]`}>{t.title}</h2>
        <p className="text-muted mt-6 mb-4">{t.text}</p>
        <Chips
          list={t.list.map(({ name }) => name)}
          chosen={index}
          onChoose={(i) => {
            setIndex(i);
            setAnswer(null);
          }}
        />
        <More to={pages.activities} className="text-brand-ink mt-5">
          {t.all(kinds)}
        </More>
      </div>
      <div className="border-line bg-surface border-t-site-mint grid gap-2.5 rounded-xl border border-t-5 p-5 @[560px]:p-7.5">
        <h3 className="mb-2 text-[1.4rem] leading-tight font-bold tracking-[-0.02em]">{one.ask}</h3>
        {one.options.map((option, i) => (
          <button
            key={option}
            type="button"
            aria-pressed={answer === i}
            onClick={() => setAnswer(i)}
            className={`min-h-12.5 rounded-lg border px-4 py-3 text-left ${
              answer !== i
                ? 'border-site-edge hover:border-brand hover:bg-site-mist'
                : right
                  ? 'border-site-leaf bg-site-leaf-soft font-semibold'
                  : 'border-site-rust bg-site-rust-soft'
            }`}
          >
            {option}
          </button>
        ))}
        <p role="status" className="text-muted mt-1.5 min-h-13.5">
          {answer !== null && (
            <>
              <b className="text-ink">{right ? t.right : t.wrong}</b> {right ? one.why : t.again}
            </>
          )}
        </p>
      </div>
    </div>
  );
}

/** Botones para elegir una cosa entre varias. */
export function Chips({
  list,
  chosen,
  onChoose,
  tone = 'bg-site-veil',
}: {
  list: string[];
  chosen: number;
  onChoose: (index: number) => void;
  tone?: string;
}) {
  return (
    <div className="flex flex-wrap gap-1.75">
      {list.map((name, i) => (
        <button
          key={name}
          type="button"
          aria-pressed={i === chosen}
          onClick={() => onChoose(i)}
          className={`min-h-11 rounded-lg px-3.75 py-1.75 font-semibold ${i === chosen ? 'bg-site-deep text-white' : `${tone} hover:brightness-95`}`}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
