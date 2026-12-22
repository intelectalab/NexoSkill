import { ArrowLeft, ChevronRight } from 'lucide-react';

import { Player } from '../questions/Player';
import { StageContext } from '../questions/stage';
import { Button } from '../ui/Button';
import { WithFormulas } from '../ui/RichText';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { practice } from './api';
import { texts } from './texts';
import { useStart } from './topics';

const t = texts.errors;
/** Cuántas entran en un repaso. Es el tamaño de una práctica en el servidor. */
const SIZE = 5;

function Back({ to, children }: { to: string; children: string }) {
  return (
    <Link
      to={to}
      className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
    >
      <ArrowLeft aria-hidden="true" className="size-5" /> {children}
    </Link>
  );
}

export function Errors() {
  const [list, error] = useLoad((signal) => practice.errors(signal), 'errors');
  const { drill, busy, message } = useStart();
  return (
    <section className="grid gap-6">
      <Back to="/practicar">{texts.session.back}</Back>
      <header className="grid gap-1">
        <h1 className="text-4xl font-bold">{t.title}</h1>
        {list !== null && list.length > 0 && <p className="text-muted text-lg">{t.about}</p>}
      </header>
      {(error ?? message) && <Notice>{error ?? message}</Notice>}
      {list === null && !error && <p role="status">{texts.loading}</p>}
      {list?.length === 0 && <p className="text-muted text-lg">{t.empty}</p>}
      {list !== null && list.length > 0 && (
        <>
          <Button className="justify-self-start" disabled={busy} onClick={drill}>
            {t.start(Math.min(list.length, SIZE))}
          </Button>
          <ul className="border-line bg-surface divide-line divide-y rounded-2xl border">
            {list.map((e) => (
              <li key={e.id}>
                <Link
                  to={`/practicar/errores/${e.id}`}
                  className="hover:bg-soft flex min-h-16 items-center gap-4 px-5 py-4 no-underline"
                >
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 font-semibold break-words">
                      <WithFormulas text={e.stem} />
                    </span>
                    <span className="text-muted block text-[15px]">
                      {e.topic} · {texts.level(e.level)} · {t.times(e.times)}
                    </span>
                    <span className="text-warn block text-[15px] font-semibold">
                      {t.left(e.streak)}
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="text-muted size-5 shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** La pregunta como la respondió, con la correcta y su explicación. */
export function ErrorReview({ id }: { id: string }) {
  const [question, error] = useLoad((signal) => practice.error(id, signal), id);
  return (
    <section className="grid gap-6">
      <Back to="/practicar/errores">{t.back}</Back>
      <h1 className="text-3xl font-bold">{t.last}</h1>
      {error && <Notice>{error}</Notice>}
      {question === null ? (
        !error && <p role="status">{texts.loading}</p>
      ) : (
        <div className="border-line bg-surface rounded-2xl border p-5 sm:p-8">
          <StageContext
            value={{
              record: () => Promise.reject(new Error('Sin grabación')),
              renewAudio: async () => String((await practice.error(id)).prompt.audio),
              voice: '',
            }}
          >
            <Player
              kind={question.kind}
              prompt={question.prompt}
              response={question.response}
              result={question.result}
              onCheck={() => Promise.reject(new Error('Ya está cerrada'))}
            />
          </StageContext>
        </div>
      )}
    </section>
  );
}
