import { AskHelp } from '../ai/tutor/AskHelp';
import { Empty } from '../ui/Empty';
import { ChevronRight } from 'lucide-react';

import { Player } from '../questions/Player';
import { StageContext } from '../questions/stage';
import { Button } from '../ui/Button';
import { WithFormulas } from '../ui/RichText';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { Sheet } from '../ui/Sheet';
import { useLoad } from '../ui/useLoad';
import { practice } from './api';
import { Back, Parts, Title, usePlace } from './place';
import { texts } from './texts';
import { useStart } from './topics';

const t = texts.errors;
/** Cuántas entran en un repaso. Es el tamaño de una práctica en el servidor. */
const SIZE = 5;

export function Errors() {
  const { base, course } = usePlace();
  const [list, error] = useLoad((signal) => practice.errors(course, signal), base);
  const { drill, busy, message } = useStart();
  return (
    <section className="grid gap-6">
      <Parts part="errors" pending={list?.length ?? 0} />
      <header className="grid gap-1">
        <Title>{t.title}</Title>
        {list !== null && list.length > 0 && <p className="text-muted text-lg">{t.about}</p>}
      </header>
      {(error ?? message) && <Notice>{error ?? message}</Notice>}
      {list === null && !error && <p role="status">{texts.loading}</p>}
      {list?.length === 0 && <Empty>{t.empty}</Empty>}
      {list !== null && list.length > 0 && (
        <>
          <Button className="justify-self-start" disabled={busy} onClick={drill}>
            {t.start(Math.min(list.length, SIZE))}
          </Button>
          <AskHelp order={{ task: 'WEAK', course }} />
          <ul className="sheet divide-line divide-y">
            {list.map((e) => (
              <li key={e.id}>
                <Link
                  to={`${base}/errores/${e.id}`}
                  className="hover:bg-soft flex min-h-16 items-center gap-4 px-2 py-4 no-underline"
                >
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 font-semibold break-words">
                      <WithFormulas text={e.stem} />
                    </span>
                    <span className="text-muted block text-[0.9375rem]">
                      {e.topic} · {texts.level(e.level)} · {t.times(e.times)}
                    </span>
                    <span className="text-warn block text-[0.9375rem] font-semibold">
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
  const { base } = usePlace();
  const [question, error] = useLoad((signal) => practice.error(id, signal), id);
  return (
    <section className="grid gap-6">
      <Back to={`${base}/errores`}>{t.back}</Back>
      <h1 className="text-3xl font-bold">{t.last}</h1>
      {error && <Notice>{error}</Notice>}
      {question === null ? (
        !error && <p role="status">{texts.loading}</p>
      ) : (
        <Sheet>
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
            <AskHelp order={{ task: 'EXPLAIN', question: question.id }} />
          </StageContext>
        </Sheet>
      )}
    </section>
  );
}
