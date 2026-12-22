import { CircleCheck, CircleDashed } from 'lucide-react';

import type { Review } from '../questions/api';
import { texts } from './texts';

const t = texts.review;

/** La calificación de una respuesta abierta, con su comentario. */
export function ReviewNote({ review }: { review: Review }) {
  return (
    <section className="border-brand-ink grid gap-3 rounded-2xl border-2 p-5">
      <p className="font-semibold">{t.title}</p>
      <p className="text-2xl font-bold tabular-nums">{t.points(review.points, review.max)}</p>
      {review.comment && <p className="whitespace-pre-wrap break-words">{review.comment}</p>}
      <ul className="grid gap-1">
        {review.criteria.map((c) => (
          <Met key={c.id} met={c.met} text={c.text} />
        ))}
      </ul>
    </section>
  );
}

export function Met({ met, text }: { met: boolean; text: string }) {
  const Icon = met ? CircleCheck : CircleDashed;
  return (
    <li className="flex items-start gap-2">
      <Icon
        aria-hidden="true"
        className={`mt-1 size-5 shrink-0 ${met ? 'text-ok' : 'text-muted'}`}
      />
      <span className="min-w-0 break-words">
        {text} <span className="text-muted">({met ? texts.task.met : texts.task.notMet})</span>
      </span>
    </li>
  );
}
