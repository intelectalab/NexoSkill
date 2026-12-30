import { Radio } from 'lucide-react';
import { useEffect, useState } from 'react';

import { navigate } from '../router';
import { Button } from '../ui/Button';
import { Cancel } from '../ui/Cancel';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { live, type OpenGame, pathOf } from './api';
import { texts } from './texts';

const t = texts.code;
const EVERY = 20_000;

/** Las partidas abiertas en los cursos del alumno, o en uno. Sin ninguna no ocupa sitio. */
export function LiveNow({ course }: { course?: string }) {
  const [games, setGames] = useState<OpenGame[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    const look = () => {
      if (document.hidden) return;
      live.mine(controller.signal).then(
        (next) => {
          if (!controller.signal.aborted) setGames(next);
        },
        // Es un aviso de más: si falla, se vuelve a mirar después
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
  const shown = games.filter((game) => course === undefined || game.course_id === course);
  if (shown.length === 0) return null;
  return (
    <ul className="grid gap-3">
      {shown.map((game) => (
        <li
          key={game.id}
          className="bg-accent text-on-accent flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl px-6 py-4"
        >
          <span className="flex min-w-0 flex-1 basis-52 items-center gap-3">
            <Radio aria-hidden="true" className="size-7 shrink-0" />
            <span className="min-w-0">
              <b className="block text-xl leading-tight">{t.now}</b>
              <span className="break-words">{game.title}</span>
            </span>
          </span>
          <Link
            to={pathOf(game.course_id, game.id)}
            className="bg-hero text-hero-ink rounded-button inline-flex min-h-11 items-center px-6 font-bold no-underline hover:brightness-110"
          >
            {t.enter}
            <span className="sr-only">: {game.title}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Entrar con el código que se proyecta. */
export function CodeButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look="plain" onClick={() => setOpen(true)}>
        {t.title}
      </Button>
      {open && <Code onClose={() => setOpen(false)} />}
    </>
  );
}

function Code({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState('');
  const digits = code.replace(/\D/g, '');
  const form = useSubmit(async () => {
    const { id, course_id } = await live.find(digits);
    navigate(pathOf(course_id, id));
  });
  return (
    <Dialog title={t.title} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.label}
          hint={t.hint}
          value={code}
          inputMode="numeric"
          autoComplete="off"
          maxLength={7}
          onChange={(e) => {
            setCode(e.target.value);
            form.clear();
          }}
          error={form.fields.code}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy || digits.length !== 6}>
            {t.enter}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
