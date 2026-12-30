import { Check, Circle, CircleCheck } from 'lucide-react';
import type { ReactNode } from 'react';

import { RichText, WithFormulas } from '../../ui/RichText';
import type { ReadyQuestion, UnreadQuestion } from '../api';
import { kinds } from '../kinds';
import { Sheet } from '../../ui/Sheet';
import { Player } from '../Player';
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
  place = String(q.number),
  children,
}: {
  question: ReadyQuestion;
  place?: string;
  children?: ReactNode;
}) {
  const { shown } = q;
  return (
    <section className={`${box} border-l-brand`}>
      <p className="text-muted text-[0.9375rem]">
        <strong className="text-ink">{place}</strong>
        {' · '}
        {kinds[q.kind]?.name}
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
      <div className="text-muted grid gap-1 text-[0.9375rem] empty:hidden">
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
    <p className="text-muted text-[0.9375rem]">{q.number}.</p>
    <p className="font-bold break-words">{q.name || t.noText}</p>
    <p className="bg-warn-soft rounded-lg px-3 py-2">
      {q.line !== null && <strong>{t.line(q.line)} </strong>}
      {q.message}
    </p>
  </section>
);

/** Así venía en el archivo y así la verá el alumno, con lo que se conservó. */
export function Compared({
  question: q,
  place = String(q.number),
}: {
  question: ReadyQuestion;
  /** «Pregunta 17 de 100». */
  place?: string;
}) {
  if (q.preview === null) return <ReadyCard question={q} place={place} />;
  const right = q.shown.lines.filter((line) => line.right);
  return (
    <article className="grid gap-3">
      <p className="text-muted text-[0.9375rem]">
        <strong className="text-ink">{place}</strong>
        {' · '}
        {kinds[q.kind]?.name}
        {q.topic && ` · ${q.topic}`}
      </p>
      <div className="grid items-start gap-4 md:grid-cols-2">
        <details open={window.innerWidth >= 768} className="bg-soft min-w-0 rounded-2xl px-5">
          <summary className="cursor-pointer py-4 font-bold">{t.before}</summary>
          <p className="pb-5 font-mono text-[0.9375rem] break-words whitespace-pre-wrap">
            {q.before}
          </p>
        </details>
        <div className="grid min-w-0 gap-3">
          <p className="pt-4 font-bold max-md:pt-0">{t.after}</p>
          <Sheet inert className="sm:p-5">
            <Player
              kind={q.preview.kind}
              prompt={q.preview.prompt}
              board={q.preview.board}
              response={null}
              result={null}
              still
              onCheck={() => Promise.reject(new Error('Solo se mira'))}
            />
          </Sheet>
          <ul className="grid gap-1 empty:hidden">
            {right.map((line, i) => (
              <li key={i} className="text-ok flex items-start gap-2 font-semibold break-words">
                <Check role="img" aria-label={t.right} className="mt-1 size-4 shrink-0" />
                <span className="min-w-0">
                  <WithFormulas text={line.text} />
                </span>
              </li>
            ))}
          </ul>
          <ul className="flex flex-wrap gap-2 empty:hidden">
            {q.kept.map((what) => (
              <li
                key={what}
                className="bg-ok-soft text-ok flex items-center gap-1.5 rounded-xl px-2.5 py-0.5 text-[0.9375rem] font-semibold"
              >
                <CircleCheck aria-hidden="true" className="size-4 shrink-0" />
                {t.kept[what]}
              </li>
            ))}
            {q.notes.map((note) => (
              <li
                key={note}
                className="bg-warn-soft text-warn rounded-xl px-2.5 py-0.5 text-[0.9375rem] font-semibold"
              >
                {note}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </article>
  );
}
