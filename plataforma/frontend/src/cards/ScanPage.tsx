import { useCallback, useEffect, useRef, useState } from 'react';

import { asApiError } from '../http';
import { texts as agenda } from '../agenda/texts';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { MenuTitle, PageNote } from '../ui/PageTitle';
import { sounds } from '../ui/sound';
import { type AfterRead, useCodeReader } from '../ui/useCodeReader';
import { cards, type Reading } from './api';
import { SCAN_PATH, texts } from './texts';

const t = texts.scan;

/** El código que lleva un carné, o null si lo leído es de otra cosa. No se abre ninguna dirección leída. */
export const codeIn = (read: string): string | null =>
  new RegExp(`${SCAN_PATH}#([A-Z0-9]{8,12})$`).exec(read)?.[1] ?? null;

const looks: Record<Reading['result'], string> = {
  PRESENT: 'bg-ok-soft text-ok',
  LATE: 'bg-warn-soft text-warn',
  ALREADY: 'bg-soft text-ink',
  NO: 'bg-bad-soft text-bad',
};
/** Cuánto se espera para aceptar el mismo carné otra vez. */
const SAME_CARD = 3000;

/** Marca a quien va llegando: un carné tras otro, sin tocar nada. Sin cámara, con el código escrito. */
export function ScanPage() {
  const say = useSay();
  const [last, setLast] = useState<(Reading & { n: number }) | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLDivElement>(null);

  const show = useCallback((reading: Reading) => {
    setLast((now) => ({ ...reading, n: (now?.n ?? 0) + 1 }));
    sounds[reading.result === 'NO' ? 'almost' : reading.result === 'ALREADY' ? 'pop' : 'right']();
  }, []);
  const read = useCallback(
    async (code: string, alive: () => boolean = () => true): Promise<AfterRead> => {
      try {
        const reading = await cards.read(code);
        if (alive()) show(reading);
      } catch (e) {
        const { fields, message } = asApiError(e);
        if (alive())
          show({
            result: 'NO',
            name: null,
            message: Object.values(fields)[0] ?? message,
            courses: [],
          });
        // No llegó al servidor: el mismo carné se vuelve a probar
        return 'again';
      }
    },
    [show],
  );

  const { video, reads } = useCodeReader({
    back: true,
    hold: SAME_CARD,
    onBlocked: () => setBlocked(true),
    onRead: (text, alive) => {
      const code = codeIn(text);
      if (code !== null) return read(code, alive);
      show({ result: 'NO', name: null, message: t.other, courses: [] });
    },
  });

  // La cámara del teléfono abrió la dirección del carné: el código ya viene en ella
  const taken = useRef('');
  useEffect(() => {
    const take = () => {
      const code = codeIn(location.pathname + location.hash);
      if (code === null || code === taken.current) return;
      taken.current = code;
      history.replaceState(null, '', location.pathname);
      void read(code).then(() => {
        taken.current = '';
      });
    };
    take();
    window.addEventListener('hashchange', take);
    return () => window.removeEventListener('hashchange', take);
  }, [read]);

  return (
    <section className="mx-auto grid w-full max-w-xl gap-5">
      <MenuTitle>{t.title}</MenuTitle>
      <PageNote>{t.detail}</PageNote>

      <div role="status" aria-live="assertive">
        {last && (
          <div
            key={last.n}
            className={`grid gap-1 rounded-2xl p-5 text-center ${looks[last.result]}`}
          >
            <p className="text-2xl font-bold">{t.results[last.result]}</p>
            {last.name && <p className="text-3xl font-bold break-words">{last.name}</p>}
            {last.message && <p className="text-lg">{last.message}</p>}
            {last.courses.map((c) => (
              <p key={c.title} className="text-lg break-words">
                {c.title}
                {(last.courses.length > 1 || c.already) &&
                  ` · ${agenda.attendance.marks[c.status]}`}
              </p>
            ))}
          </div>
        )}
      </div>

      {reads && !blocked && (
        <video
          ref={video}
          autoPlay
          muted
          playsInline
          aria-label={t.camera}
          className="bg-ink aspect-square max-h-[50dvh] w-full rounded-2xl object-cover"
        />
      )}
      <p className="text-lg">{blocked ? t.blocked : reads ? t.ask : t.phone}</p>

      <form
        noValidate
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || typed.trim() === '') return;
          setBusy(true);
          void read(typed).then((after) => {
            setBusy(false);
            if (after === undefined) setTyped('');
            field.current?.querySelector('input')?.focus();
          });
        }}
      >
        <div ref={field}>
          <Field
            label={t.label}
            hint={t.hint}
            value={typed}
            maxLength={300}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="text-xl tracking-wider uppercase"
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
        <Button type="submit" disabled={busy}>
          {t.mark}
        </Button>
      </form>

      <details className="border-line rounded-xl border px-4">
        <summary className="text-brand-ink min-h-11 cursor-pointer content-center font-semibold">
          {say(t.forgot)}
        </summary>
        <p className="pb-4">{say(t.forgotDetail)}</p>
      </details>
    </section>
  );
}
