import { ArrowLeft } from 'lucide-react';

import { when } from '../dates';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { practice } from './api';
import { texts } from './texts';
import { useStart } from './topics';

const t = texts.history;

/** Las últimas prácticas, para revisarlas o repetir ese nivel. */
export function History() {
  const [list, error] = useLoad((signal) => practice.history(signal), 'history');
  const { start, busy, message } = useStart();
  return (
    <section className="grid gap-6">
      <Link
        to="/practicar"
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {texts.session.back}
      </Link>
      <h1 className="text-4xl font-bold">{t.title}</h1>
      {message && <Notice>{message}</Notice>}
      <Loaded value={list} error={error}>
        {(all) =>
          all.length === 0 ? (
            <p className="text-muted text-lg">{t.empty}</p>
          ) : (
            <ul className="border-line bg-surface divide-line divide-y rounded-2xl border">
              {all.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4"
                >
                  <div className="min-w-0 flex-1 basis-56">
                    <Link
                      to={`/practicar/${p.id}`}
                      className="text-brand-ink text-lg font-semibold break-words"
                    >
                      {p.topic ?? texts.session.drill}
                    </Link>
                    <p className="text-muted">
                      {p.level !== null && `${texts.level(p.level)} · `}
                      {when(p.at)}
                    </p>
                    <p className="font-semibold tabular-nums">
                      {texts.session.right(p.right, p.total)}
                      {!p.finished && ` · ${t.unfinished}`}
                    </p>
                  </div>
                  <RepeatButton
                    busy={busy}
                    onClick={
                      p.topic_id !== null && p.level !== null
                        ? () => start(String(p.topic_id), p.level ?? 1)
                        : null
                    }
                    label={p.finished ? t.again : t.resume}
                    of={p.topic ?? ''}
                  />
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </section>
  );
}

/** Un repaso de errores no se repite: cada vez trae los que quedan. */
function RepeatButton({
  busy,
  onClick,
  label,
  of,
}: {
  busy: boolean;
  onClick: (() => void) | null;
  label: string;
  of: string;
}) {
  if (onClick === null) return null;
  return (
    <Button look="plain" disabled={busy} onClick={onClick}>
      {label}
      <span className="sr-only">: {of}</span>
    </Button>
  );
}
