import { CalendarCheck, Check } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { type OpenSession, sessions } from './sessions';
import { sessionTexts } from './sessionTexts';

const t = sessionTexts.mine;
const EVERY = 60_000;

/** La asistencia que el alumno puede marcar ahora, en todos sus cursos o en uno. Sin ninguna no ocupa sitio. */
export function MarkMine({ course }: { course?: string }) {
  const [open, setOpen] = useState<OpenSession[]>([]);
  /** Lo recién marcado ya no viene del servidor, pero su respuesta se queda a la vista. */
  const [done, setDone] = useState<{ session: OpenSession; text: string }[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    const look = () => {
      if (document.hidden) return;
      sessions.open(controller.signal).then(
        (next) => {
          if (!controller.signal.aborted) setOpen(next);
        },
        // Si falla, se vuelve a mirar después
        () => undefined,
      );
    };
    look();
    const timer = setInterval(look, EVERY);
    document.addEventListener('visibilitychange', look);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  const shown = open.filter(
    (one) =>
      (course === undefined || one.course_id === course) &&
      !done.some((d) => d.session.id === one.id),
  );
  const box = 'border-brand bg-surface grid gap-3 rounded-2xl border-2 p-5';
  return (
    <div className="grid gap-3 empty:hidden">
      {done.map(({ session, text }) => (
        <div key={session.id} className={box}>
          <p role="status" className="flex items-center gap-2 text-lg font-bold">
            <Check aria-hidden="true" className="text-ok size-6 shrink-0" strokeWidth={3} />
            {text}
          </p>
          <p className="text-muted break-words">{nameOf(session)}</p>
        </div>
      ))}
      {shown.map((one) => (
        <section key={one.id} aria-label={`${t.button}: ${one.course}`} className={box}>
          <One
            session={one}
            onDone={(text) => setDone((old) => [...old, { session: one, text }])}
          />
        </section>
      ))}
    </div>
  );
}

const nameOf = (s: OpenSession) => [s.course, s.title].filter(Boolean).join(' · ');

function One({ session, onDone }: { session: OpenSession; onDone: (text: string) => void }) {
  const [code, setCode] = useState('');
  const form = useSubmit(async () => {
    const { status, already } = await sessions.mark(session.id, code);
    onDone(already ? t.already : (t.done[status] ?? t.already));
  });
  // Sin código, el motivo no tiene campo donde salir
  const problem = form.message ?? (session.needs_code ? null : form.fields.code);
  return (
    <form onSubmit={form.onSubmit} className="grid gap-3" noValidate>
      <p className="flex items-start gap-3">
        <CalendarCheck aria-hidden="true" className="text-brand-ink size-7 shrink-0" />
        <span className="min-w-0">
          <b className="block text-lg leading-tight break-words">{nameOf(session)}</b>
          <span className="text-muted">{t.until(session.until)}</span>
        </span>
      </p>
      {session.needs_code && (
        <div className="max-w-xs">
          <Field
            label={t.code}
            value={code}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            maxLength={10}
            className="text-2xl font-bold tracking-widest uppercase"
            onChange={(e) => {
              setCode(e.target.value);
              form.clear();
            }}
            error={form.fields.code}
          />
        </div>
      )}
      {problem && <Notice>{problem}</Notice>}
      <Button
        type="submit"
        className="justify-self-start text-lg"
        disabled={form.busy || (session.needs_code && code.trim() === '')}
      >
        {t.button}
      </Button>
    </form>
  );
}
