import {
  CalendarClock,
  CalendarDays,
  Check,
  DoorOpen,
  ExternalLink,
  type LucideIcon,
  Video,
} from 'lucide-react';
import type { ReactNode } from 'react';

import { hour } from '../dates';
import { Link } from '../ui/Link';
import type { Entry, EntryKind } from './api';
import { texts } from './texts';

const t = texts.calendar;
const icons: Record<EntryKind, LucideIcon> = {
  OPENS: DoorOpen,
  CLOSES: CalendarClock,
  DUE: CalendarClock,
  CLASS: Video,
  EVENT: CalendarDays,
};

export function EntryRow({
  entry: e,
  plain = false,
  children,
}: {
  entry: Entry;
  /** Sin ícono ni margen, dentro de otra lista. */
  plain?: boolean;
  children?: ReactNode;
}) {
  const Icon = icons[e.kind];
  const quiet = e.done || e.cancelled;
  return (
    <li className={`flex flex-wrap items-start gap-x-4 gap-y-2 ${plain ? '' : 'px-5 py-3'}`}>
      {!plain && (
        <Icon
          aria-hidden="true"
          className={`mt-0.5 size-6 shrink-0 ${quiet ? 'text-muted' : 'text-brand-ink'}`}
        />
      )}
      <div className="min-w-0 flex-1 basis-48">
        {e.path === null ? (
          <p className="font-semibold break-words">{e.title}</p>
        ) : (
          <Link to={e.path} className="font-semibold break-words">
            {e.title}
          </Link>
        )}
        <p className="text-muted text-[15px] break-words">
          {t.kinds[e.kind]} · {e.minutes === null ? hour(e.at) : t.lasts(e.at, e.minutes)}
          {e.course && ` · ${e.course.title}`}
          {e.event?.audience === 'PERSONAL' && ` · ${t.onlyMe}`}
        </p>
        {e.cancelled && <p className="text-warn font-semibold">{t.cancelled}</p>}
        {e.done && !e.cancelled && (
          <p className="text-ok flex items-center gap-1 font-semibold">
            <Check aria-hidden="true" className="size-4" /> {t.done}
          </p>
        )}
        {e.url && (
          <a
            href={e.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand-ink inline-flex min-h-11 items-center gap-1 font-semibold"
          >
            {t.link} <ExternalLink aria-hidden="true" className="size-4" />
          </a>
        )}
      </div>
      {children}
    </li>
  );
}
