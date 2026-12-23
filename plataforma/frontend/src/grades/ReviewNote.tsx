import { CircleCheck, CircleDashed } from 'lucide-react';

import { PenScore, TeacherNote } from '../ui/Pen';
import type { Review } from '../questions/api';
import { texts } from './texts';

const t = texts.review;

/** La calificación de una respuesta abierta, con su comentario. */
export function ReviewNote({ review }: { review: Review }) {
  return (
    <section className="border-line grid gap-3 border-t pt-4">
      <p className="font-semibold">{t.title}</p>
      <PenScore>{t.points(review.points, review.max)}</PenScore>
      {review.comment && <TeacherNote text={review.comment} />}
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
