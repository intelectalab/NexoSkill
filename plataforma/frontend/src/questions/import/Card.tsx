import { Check, Circle } from 'lucide-react';
import type { ReactNode } from 'react';

import { RichText, WithFormulas } from '../../ui/RichText';
import type { ReadyQuestion, UnreadQuestion } from '../api';
import { kinds } from '../kinds';
import { Stem } from '../Stem';
import { texts } from '../texts';

const t = texts.import.card;
const box = 'border-line bg-surface grid gap-2 rounded-xl border border-l-4 p-4';

/** El texto que comparten las que siguen. */
export const Story = ({ text }: { text: string }) => (
  <section className="bg-soft rounded-xl p-4">
    <p className="font-bold">{t.case}</p>
    <RichText text={text} />
  </section>
);

/** Una pregunta que se entendió, con su respuesta. */
export function ReadyCard({
  question: q,
  children,
}: {
  question: ReadyQuestion;
  children?: ReactNode;
}) {
  const { shown } = q;
  return (
    <section className={`${box} border-l-brand`}>
      <p className="text-muted text-[15px]">
        {q.number}. {kinds[q.kind]?.name}
        {q.topic && ` · ${q.topic}`}
      </p>
      <div className="font-bold break-words">
        <Stem prompt={{ stem: shown.stem, figures: q.preview?.prompt.figures ?? [] }} />
      </div>
      <ul className="grid gap-1.5">
        {shown.lines.map((line, i) => (
          <li
            key={i}
            className={`flex items-start gap-2 break-words ${line.right ? 'text-ok font-bold' : ''}`}
          >
            {line.right !== null &&
              (line.right ? (
                <Check role="img" aria-label={t.right} className="mt-1 size-4 shrink-0" />
              ) : (
                <Circle aria-hidden="true" className="mt-1.5 size-3.5 shrink-0" />
              ))}
            <span className="min-w-0">
              <WithFormulas text={line.text} />
              {line.to !== undefined && (
                <>
                  {' → '}
                  <strong>
                    <WithFormulas text={line.to} />
                  </strong>
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
      <div className="text-muted grid gap-1 text-[15px] empty:hidden">
        {q.kind === 'essay' && <p>{t.essay}</p>}
        {shown.explanation && (
          <p>
            <WithFormulas text={t.explanation(shown.explanation)} />
          </p>
        )}
        {q.traits.includes('LAST') && <p>{t.last}</p>}
      </div>
      {children}
    </section>
  );
}

/** Una que no se entendió: qué falta, y en qué línea. */
export const UnreadCard = ({ question: q }: { question: UnreadQuestion }) => (
  <section className={`${box} border-l-warn`}>
    <p className="text-muted text-[15px]">{q.number}.</p>
    <p className="font-bold break-words">{q.name || t.noText}</p>
    <p className="bg-warn-soft rounded-lg px-3 py-2">
      {q.line !== null && <strong>{t.line(q.line)} </strong>}
      {q.message}
    </p>
  </section>
);
