import { money } from '../money';
import type { ReactNode } from 'react';

import { when } from '../dates';
import type { Complaint } from './api';
import { texts } from './texts';

const t = texts.book;

/** Todo lo que dice una hoja del libro. */
export function Sheet({ complaint: c }: { complaint: Complaint }) {
  const lines: [string, ReactNode][] = [
    [t.at, when(c.at)],
    [texts.complaints.from, `${c.name} (${c.document})`],
    [t.email, c.email],
    ['Teléfono', c.phone],
    [t.address, c.address],
    ['Apoderado', c.guardian],
    [t.service, c.service],
    ['Monto', c.amount === null ? null : money(c.amount)],
    ['Qué pasó', c.detail],
    [t.request, c.request],
  ];
  return (
    <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[10rem_1fr]">
      {lines
        .filter(([, value]) => value !== null)
        .map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="text-muted">{name}</dt>
            <dd className="mb-2 break-words whitespace-pre-wrap sm:mb-0">{value}</dd>
          </div>
        ))}
    </dl>
  );
}
