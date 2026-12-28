import {
  Award,
  Bell as BellIcon,
  BookOpen,
  CalendarClock,
  CircleHelp,
  ClipboardCheck,
  CreditCard,
  Database,
  type LucideIcon,
  Medal,
  PackageOpen,
  Presentation,
  ShoppingCart,
  Sparkles,
  Timer,
  Megaphone,
  MessageCircle,
  Users,
} from 'lucide-react';
import { useState } from 'react';

import { when } from '../dates';
import { navigate, usePath } from '../router';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { useLoad } from '../ui/useLoad';
import { notices } from './api';
import { texts } from './texts';

const t = texts.bell;
const icons: Record<string, LucideIcon> = {
  ANNOUNCEMENT: Megaphone,
  TRAINING: ClipboardCheck,
  GRADE: ClipboardCheck,
  CERTIFICATE: Award,
  BADGE: Medal,
  MOCK: Timer,
  DATE: CalendarClock,
  FAMILY: Users,
  MESSAGE: MessageCircle,
  REMINDER: BookOpen,
  COURSE: BookOpen,
  SALE: ShoppingCart,
  SUPPORT: CircleHelp,
  COMPLAINT: CircleHelp,
  CREDITS: Sparkles,
  PLAN: CreditCard,
  TRANSFER: PackageOpen,
  PRESENTATION: Presentation,
  QUESTIONS: Database,
};

/** Se actualiza al cambiar de pantalla: no hace falta tener la página preguntando todo el tiempo. */
export function Bell() {
  const path = usePath();
  const [inbox, error, setInbox] = useLoad((signal) => notices.inbox(signal), path);
  const [open, setOpen] = useState(false);
  const unread = inbox?.unread ?? 0;
  const read = (id?: string) => void notices.read(id).then(setInbox, () => undefined);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hover:bg-soft relative grid size-11 shrink-0 place-items-center rounded-full"
      >
        <BellIcon aria-hidden="true" className="size-5" />
        <span className="sr-only">{t.open(unread)}</span>
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="bg-accent text-on-accent absolute top-1 right-0.5 grid h-5 min-w-5 place-items-center rounded-full px-1 text-xs font-bold tabular-nums"
          >
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <Dialog title={t.title} onClose={() => setOpen(false)}>
          <div className="grid gap-4">
            {(inbox?.items.length ?? 0) === 0 ? (
              <p className="text-muted">
                {inbox === null && !error ? t.loading : (error ?? t.empty)}
              </p>
            ) : (
              <ul className="divide-line -mx-2 divide-y">
                {inbox?.items.map((n) => {
                  const Icon = icons[n.kind] ?? BellIcon;
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => {
                          if (!n.read) read(n.id);
                          setOpen(false);
                          navigate(n.path);
                        }}
                        className="hover:bg-soft flex min-h-14 w-full items-start gap-3 rounded-xl px-2 py-3 text-left"
                      >
                        <Icon
                          aria-hidden="true"
                          className={`mt-0.5 size-5 shrink-0 ${n.read ? 'text-muted' : n.severity === 'URGENT' ? 'text-bad' : 'text-brand-ink'}`}
                        />
                        <span className="min-w-0 flex-1">
                          <span className={`block break-words ${n.read ? '' : 'font-bold'}`}>
                            {n.title}
                          </span>
                          <span className="text-muted line-clamp-6 block text-[15px] break-words whitespace-pre-line">
                            {n.body}
                          </span>
                          <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-[15px]">
                            <span className="text-muted">{when(n.at)}</span>
                            {n.action && (
                              <span className="text-brand-ink font-semibold">{n.action}</span>
                            )}
                          </span>
                        </span>
                        {!n.read && (
                          <span className="bg-brand mt-2 size-2.5 shrink-0 rounded-full">
                            <span className="sr-only">{t.unread}</span>
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="flex flex-wrap gap-3">
              {unread > 0 && <Button onClick={() => read()}>{t.readAll}</Button>}
              <Button
                look="plain"
                onClick={() => {
                  setOpen(false);
                  navigate('/anuncios');
                }}
              >
                {t.all}
              </Button>
              <Button look="plain" onClick={() => setOpen(false)}>
                {t.close}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
