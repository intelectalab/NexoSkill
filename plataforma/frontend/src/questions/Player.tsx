import { CircleCheck, CircleDashed, CircleX, Lightbulb, Send } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { asApiError } from '../http';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import type { Prompt, Result } from './api';
import { kinds } from './kinds';
import type { AnyKind } from './kinds/define';
import { texts } from './texts';

const t = texts.player;

const looks = {
  CORRECT: { icon: CircleCheck, box: 'bg-ok-soft', ink: 'text-ok' },
  PARTIAL: { icon: CircleDashed, box: 'bg-warn-soft', ink: 'text-warn' },
  WRONG: { icon: CircleX, box: 'bg-bad-soft', ink: 'text-bad' },
  SENT: { icon: Send, box: 'bg-soft', ink: 'text-brand-ink' },
};

const percent = (fraction: number) => Math.round(fraction * 100);

/**
 * Una pregunta con su botón Comprobar. No sabe si acertó hasta que lo dice el servidor.
 * La usan el alumno y la vista previa del docente.
 */
export function Player({
  kind,
  prompt,
  response,
  result: initial,
  onCheck,
  children,
}: {
  kind: string;
  prompt: Prompt;
  response: unknown;
  result: Result | null;
  onCheck: (response: unknown) => Promise<Result>;
  /** Qué sigue, cuando la pregunta ya se cerró. */
  children?: ReactNode;
}) {
  const view = kinds[kind] as AnyKind;
  const [value, setValue] = useState<unknown>(response ?? view.start?.(prompt) ?? null);
  const [result, setResult] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Al comprobar, el foco va al resultado: se lee en voz alta, queda a la vista y Tab sigue desde ahí
  const panel = useRef<HTMLDivElement>(null);
  const [checks, setChecks] = useState(0);
  useEffect(() => {
    if (checks > 0) panel.current?.focus();
  }, [checks]);
  const closed = result !== null && result.state !== 'RETRY';
  const discarded = result?.state === 'RETRY' ? result.discarded : [];

  const check = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await onCheck(value);
      setResult(next);
      setChecks((n) => n + 1);
      // La opción descartada ya no se puede volver a enviar
      if (next.state === 'RETRY' && next.discarded.length > 0) setValue(null);
    } catch (e) {
      const problem = asApiError(e);
      setError(problem.fields.response ?? problem.message);
    }
    setBusy(false);
  };

  return (
    <form
      className="grid gap-6"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && !closed && value !== null && view.ready(prompt, value)) void check();
      }}
    >
      <div className="text-lg">
        <RichText text={prompt.stem} />
      </div>
      <view.Answer
        prompt={prompt}
        value={discarded.length > 0 && value === null ? null : value}
        onChange={(next) => {
          setValue(next);
          setError(null);
        }}
        disabled={closed || busy}
        discarded={discarded}
      />

      <div ref={panel} tabIndex={-1} className="grid gap-4 outline-none empty:hidden">
        {result?.state === 'RETRY' && <Retry result={result} />}
        {result !== null && result.state !== 'RETRY' && (
          <Closed view={view} prompt={prompt} result={result} />
        )}
      </div>
      {error && <Notice>{error}</Notice>}

      {closed ? (
        children
      ) : (
        <Button
          type="submit"
          className="justify-self-start"
          disabled={busy || value === null || !view.ready(prompt, value)}
        >
          {busy
            ? t.checking
            : kind === 'essay'
              ? t.send
              : result?.state === 'RETRY'
                ? t.again
                : t.check}
        </Button>
      )}
    </form>
  );
}

function Feedback({ items }: { items: string[] }) {
  return items.map((text) => <p key={text}>{text}</p>);
}

function Retry({ result }: { result: Extract<Result, { state: 'RETRY' }> }) {
  return (
    <div className="bg-warn-soft grid gap-2 rounded-2xl p-5">
      <p className="text-warn font-bold">
        {result.fraction > 0 ? t.almost(percent(result.fraction)) : t.retry}
      </p>
      <Feedback items={result.feedback} />
      {result.hint && (
        <div className="flex items-start gap-2">
          <Lightbulb aria-hidden="true" className="text-warn mt-1 size-5 shrink-0" />
          <div>
            <p className="font-semibold">{t.hint}</p>
            <RichText text={result.hint} />
          </div>
        </div>
      )}
    </div>
  );
}

function Closed({
  view,
  prompt,
  result,
}: {
  view: AnyKind;
  prompt: Prompt;
  result: Exclude<Result, { state: 'RETRY' }>;
}) {
  const { icon: Icon, box, ink } = looks[result.state];
  const sent = result.state === 'SENT';
  const hasModel = !sent || Boolean((result.solution as { text?: string }).text);
  return (
    <div className={`grid gap-3 rounded-2xl p-5 ${box}`}>
      <p className={`flex items-center gap-2 text-xl font-bold ${ink}`}>
        <Icon aria-hidden="true" className="size-7 shrink-0" />
        {t.states[result.state]}
        {result.state === 'PARTIAL' && ` · ${t.partial(percent(result.fraction ?? 0))}`}
      </p>
      {sent && <p>{t.sent}</p>}
      <Feedback items={result.feedback} />
      {result.state !== 'CORRECT' && hasModel && (
        <div>
          <p className="font-semibold">{sent ? t.model : t.solution}</p>
          <view.Solution prompt={prompt} solution={result.solution} />
        </div>
      )}
      <div>
        <p className="font-semibold">{t.explanation}</p>
        <RichText text={result.explanation} />
      </div>
    </div>
  );
}
