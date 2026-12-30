import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { asApiError, request } from '../http';
import { api } from '../institution/api';
import type { Prompt, Result } from '../questions/api';
import { kinds } from '../questions/kinds';
import type { AnyKind } from '../questions/kinds/define';
import { Closed } from '../questions/Player';
import { StageContext } from '../questions/stage';
import { Stem } from '../questions/Stem';
import { applyBrand } from '../theme/brand';
import { applyLevel } from '../theme/level';
import { drawnAs } from '../theme/look';
import { Notice } from '../ui/Notice';
import { texts as t } from './texts';

interface Asked {
  /** El único sitio con el que habla este marco. */
  site: string;
  review: boolean;
  solution: boolean;
  kind: string;
  prompt: Prompt;
}

/** Lo que se dicen este marco y la página de Moodle. */
interface Said {
  nexo: 'ready' | 'height' | 'answer' | 'start';
  height?: number;
  /** Null: todavía no responde nada. */
  response?: unknown;
  complete?: boolean;
}

const ask = <T,>(path: string, body: unknown) =>
  request<{ data: T }>('POST', path, { body }).then(({ data }) => data);

/**
 * Una pregunta dentro del cuestionario de Moodle. No guarda ni califica: cada cambio se lo pasa a Moodle, que lo guarda
 * como cualquier respuesta suya.
 */
export function QuestionFrame() {
  const [token] = useState(() => location.hash.slice(1));
  const [asked, setAsked] = useState<Asked | null>(null);
  const [response, setResponse] = useState<unknown>(undefined);
  const [result, setResult] = useState<Exclude<Result, { state: 'RETRY' }> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    // El aspecto de la institución es lo de menos: si no llega, la pregunta igual se responde
    api.institution(new AbortController().signal).then(
      (i) => {
        if (gone) return;
        applyBrand(i.brand_color, i.style, i.look);
        applyLevel(drawnAs(i.level, i.look), false, i.classic_look);
      },
      () => undefined,
    );
    ask<Asked>('/qtype/frame', { token }).then(
      (next) => {
        if (!gone) setAsked(next);
      },
      (e: unknown) => {
        if (!gone) setError(asApiError(e).message);
      },
    );
    return () => {
      gone = true;
    };
  }, [token]);

  // Moodle contesta con lo que tiene guardado: hasta entonces no se puede escribir encima
  useEffect(() => {
    if (!asked) return;
    const listen = (e: MessageEvent<Said | null>) => {
      if (e.origin !== asked.site || e.source !== window.parent || e.data?.nexo !== 'start') return;
      const saved = e.data.response ?? null;
      setResponse((now: unknown) => (now === undefined ? saved : now));
      if (asked.solution && saved !== null)
        ask<Exclude<Result, { state: 'RETRY' }>>('/qtype/frame/review', {
          token,
          response: saved,
        }).then(setResult, (problem: unknown) => setError(asApiError(problem).message));
    };
    window.addEventListener('message', listen);
    tell(asked.site, { nexo: 'ready' });
    return () => window.removeEventListener('message', listen);
  }, [asked, token]);

  const box = useRef<HTMLElement>(null);
  const site = asked?.site;
  useLayoutEffect(() => {
    if (!box.current || site === undefined) return;
    const measure = () =>
      tell(site, { nexo: 'height', height: Math.ceil(box.current?.offsetHeight ?? 0) });
    const watch = new ResizeObserver(measure);
    watch.observe(box.current);
    measure();
    return () => watch.disconnect();
  }, [site]);

  return (
    <main ref={box} className="grid grid-cols-[minmax(0,1fr)] gap-6 p-4">
      {error && <Notice>{error}</Notice>}
      {asked && response !== undefined ? (
        <One
          asked={asked}
          first={response}
          result={result}
          onAnswer={(next, complete) =>
            tell(asked.site, { nexo: 'answer', response: next, complete })
          }
        />
      ) : (
        !error && <p role="status">{t.frame.loading}</p>
      )}
    </main>
  );
}

function tell(site: string, said: Said) {
  window.parent.postMessage(said, site);
}

function One({
  asked,
  first,
  result,
  onAnswer,
}: {
  asked: Asked;
  first: unknown;
  result: Exclude<Result, { state: 'RETRY' }> | null;
  onAnswer: (response: unknown, complete: boolean) => void;
}) {
  const view = kinds[asked.kind] as AnyKind;
  const { prompt } = asked;
  const [value, setValue] = useState<unknown>(first ?? view.start?.(prompt) ?? null);
  return (
    <StageContext
      value={{ record: () => Promise.reject(new Error()), renewAudio: null, voice: '' }}
    >
      <div className="text-xl leading-snug font-semibold">
        <Stem prompt={prompt} />
      </div>
      {asked.review && first === null ? (
        <p className="font-semibold">{t.frame.blank}</p>
      ) : (
        <view.Answer
          prompt={prompt}
          value={value}
          onChange={(next) => {
            setValue(next);
            onAnswer(next, next !== null && view.ready(prompt, next));
          }}
          disabled={asked.review}
          discarded={[]}
          notes={result?.notes}
        />
      )}
      {result && <Closed view={view} prompt={prompt} result={result} />}
    </StageContext>
  );
}
