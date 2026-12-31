import { type ReactNode, useEffect, useRef, useState } from 'react';

import { type ApiError, asApiError } from '../../http';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Notice } from '../../ui/Notice';
import { RichText } from '../../ui/RichText';
import { TextArea } from '../../ui/TextArea';
import type { ChatApi, Turn } from './api';
import { texts as t } from './texts';

const EVERY = 2000;
const LONGEST = 1000;

/** Lo que llega actualiza lo que ya estaba; lo que se contestó sin la IA no está en el servidor y no se pierde. */
const merge = (shown: Turn[], next: Turn[]) => [
  ...shown.map((s) => next.find((n) => n.id === s.id) ?? s),
  ...next.filter((n) => !shown.some((s) => s.id === n.id)),
];

/** Una conversación con la IA sobre un curso: lo hablado arriba y dónde escribir abajo. */
export function Thread<S extends { open: boolean; turns?: Turn[] }>({
  course,
  api,
  first,
  title,
  about,
  placeholder,
  told,
  closed = null,
  note,
  onState,
  onProblem,
  after,
  onClose,
}: {
  course: string;
  api: ChatApi<S>;
  first: Turn[];
  title: string;
  about: string;
  placeholder: string;
  /** Lo que se agrega cuando se avisó a alguien. */
  told?: string;
  /** Por qué no se puede escribir ahora. */
  closed?: string | null;
  note: ReactNode;
  onState: (next: S) => void;
  /** Se encarga de decirlo: devuelve verdadero. */
  onProblem?: (error: ApiError) => boolean;
  after?: (turn: Turn) => ReactNode;
  onClose: () => void;
}) {
  const [turns, setTurns] = useState(first);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** El mismo mensaje, si la respuesta se perdió en el camino. */
  const key = useRef<{ of: string; id: string } | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const waits = turns.some((x) => x.state === 'WAITING');
  const last = turns.at(-1);

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'nearest' });
  }, [last?.id, last?.state]);

  useEffect(() => {
    if (!waits) return;
    const controller = new AbortController();
    const look = () =>
      api.open(course, controller.signal).then(
        (next) => {
          setTurns((now) => merge(now, next.turns ?? []));
          onState(next);
        },
        // Un corte de internet no pierde la respuesta: se vuelve a mirar
        () => undefined,
      );
    void look();
    const timer = setInterval(() => void look(), EVERY);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
    // Solo mientras se espera
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waits, course]);

  const send = async () => {
    const text = message.trim();
    if (text === '' || busy || waits) return;
    setBusy(true);
    setProblem(null);
    if (key.current?.of !== text) key.current = { of: text, id: crypto.randomUUID() };
    try {
      const turn = await api.ask(course, key.current.id, text);
      key.current = null;
      setMessage('');
      setTurns((now) => merge(now, [turn]));
    } catch (e) {
      const error = asApiError(e);
      if (!onProblem?.(error)) setProblem(error.fields.message ?? error.message);
    }
    setBusy(false);
  };
  const restart = async () => {
    try {
      await api.forget(course);
      setTurns([]);
      setProblem(null);
    } catch (e) {
      setProblem(asApiError(e).message);
    }
  };

  return (
    <Dialog title={title} size="side" autosaved onClose={onClose}>
      <div className="grid min-h-full grid-cols-[minmax(0,1fr)] grid-rows-[1fr_auto] gap-5">
        <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-5">
          <p className="text-muted">{about}</p>
          <ol role="log" aria-live="polite" aria-label={title} className="grid gap-5">
            {turns.map((turn) => (
              <li key={turn.id} className="grid grid-cols-[minmax(0,1fr)] gap-3">
                <p className="bg-chip max-w-[85%] justify-self-end rounded-2xl px-4 py-2.5 break-words whitespace-pre-wrap">
                  <span className="sr-only">{t.you}: </span>
                  {turn.asked}
                </p>
                <div
                  role={turn.state === 'SUPPORT' ? 'alert' : undefined}
                  className={`grid gap-3 rounded-2xl px-4 py-3 break-words ${turn.state === 'SUPPORT' ? 'bg-warn-soft text-lg' : 'bg-soft'}`}
                >
                  <span className="sr-only">{t.ai}: </span>
                  {turn.state === 'WAITING' ? (
                    <p>{t.writing}</p>
                  ) : turn.state === 'DONE' ? (
                    <RichText text={turn.text ?? ''} />
                  ) : (
                    <p className="whitespace-pre-wrap">{turn.text ?? t.failed}</p>
                  )}
                  {turn.state === 'SUPPORT' && told && <p className="font-semibold">{told}</p>}
                  {after?.(turn)}
                </div>
              </li>
            ))}
          </ol>
          {turns.length === 0 && <p>{t.empty}</p>}
          <div ref={end} />
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
          noValidate
          className="bg-surface border-line sticky -bottom-6 -mb-6 grid gap-3 border-t py-4"
        >
          {problem && <Notice>{problem}</Notice>}
          {closed === null ? (
            <>
              <TextArea
                label={t.label}
                rows={2}
                maxLength={LONGEST}
                value={message}
                placeholder={placeholder}
                onChange={(e) => setMessage(e.target.value)}
                onKeyDown={(e) => {
                  // Enter envía; con mayúsculas, baja de línea
                  if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  void send();
                }}
              />
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <Button type="submit" disabled={busy || waits || message.trim() === ''}>
                  {t.send}
                </Button>
                {note}
              </div>
            </>
          ) : (
            <p role="status">{closed}</p>
          )}
          <p className="text-muted text-[0.9375rem]">
            {t.kept}{' '}
            {turns.length > 0 && !waits && (
              <button
                type="button"
                onClick={() => void restart()}
                className="text-brand-ink min-h-11 font-semibold underline"
              >
                {t.again}
              </button>
            )}
          </p>
        </form>
      </div>
    </Dialog>
  );
}
