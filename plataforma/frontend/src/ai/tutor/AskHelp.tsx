import { Sparkles } from 'lucide-react';
import { useContext, useEffect, useRef, useState } from 'react';

import { asApiError } from '../../http';
import { TemplateContext } from '../../template';
import { Button } from '../../ui/Button';
import { Notice } from '../../ui/Notice';
import { RichText } from '../../ui/RichText';
import { useLoad } from '../../ui/useLoad';
import { memory } from '../memory';
import { type HelpOrder, type HelpState, tutor } from './api';
import { texts as t } from './texts';

/**
 * Un botón de ayuda con IA para quien estudia, y lo que contesta. Si la institución no la encendió, o no es para su edad, no
 * aparece nada: eso lo decide el servidor.
 */
export function AskHelp({ order }: { order: HelpOrder }) {
  const { ai = false, guest = false } = useContext(TemplateContext);
  return ai && !guest ? <Offered order={order} /> : null;
}

function Offered({ order }: { order: HelpOrder }) {
  const [state, , setState] = useLoad(tutor.state, 'ayuda');
  return state?.open ? (
    <Ask key={JSON.stringify(order)} order={order} state={state} onState={setState} />
  ) : null;
}

function Ask({
  order,
  state,
  onState,
}: {
  order: HelpOrder;
  state: Extract<HelpState, { open: true }>;
  onState: (next: HelpState) => void;
}) {
  const place = `ai-help:${JSON.stringify(order)}`;
  // Lo que ya pidió en esta pestaña se vuelve a mostrar: no gasta otra
  const [asked] = useState(() => memory.get(place));
  const [busy, setBusy] = useState(asked !== null && !state.exam);
  const [text, setText] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const life = useRef(new AbortController());
  /** El mismo pedido, si la respuesta se perdió en el camino. */
  const key = useRef<string | null>(null);

  const read = (id: string, signal: AbortSignal) =>
    tutor
      .read(id, signal, t.failed)
      .then(setText, (e: unknown) => {
        if (signal.aborted) return;
        memory.set(place, null);
        setProblem(asApiError(e).message);
      })
      .finally(() => {
        if (!signal.aborted) setBusy(false);
      });

  useEffect(() => {
    const controller = new AbortController();
    life.current = controller;
    if (asked !== null && !state.exam) void read(asked, controller.signal);
    return () => controller.abort();
    // Solo al abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = async () => {
    const { signal } = life.current;
    setBusy(true);
    setProblem(null);
    setText(null);
    key.current ??= crypto.randomUUID();
    try {
      const id = await tutor.ask(key.current, order);
      key.current = null;
      if (signal.aborted) return;
      memory.set(place, id);
      await read(id, signal);
      if (!signal.aborted) void tutor.state(signal).then(onState, () => undefined);
    } catch (e) {
      if (signal.aborted) return;
      setProblem(asApiError(e).message);
      setBusy(false);
    }
  };

  if (state.exam) return <p className="text-muted">{t.exam}</p>;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] justify-items-start gap-2">
      {text !== null && (
        <div role="status" className="bg-soft grid w-full gap-3 rounded-xl p-4">
          <RichText text={text} />
          <p className="text-muted text-[0.9375rem]">{t.warning}</p>
        </div>
      )}
      {busy && <p role="status">{t.writing}</p>}
      {problem && <Notice>{problem}</Notice>}
      {!busy && state.left > 0 && (
        <Button look="plain" onClick={() => void go()}>
          <Sparkles aria-hidden="true" className="-ml-1 inline size-5" />{' '}
          {text === null ? t[order.task] : t.again}
        </Button>
      )}
      {!busy && (
        <p className="text-muted text-[0.9375rem]">
          {state.left > 0 ? t.left(state.left) : t.none(state.limit)}
        </p>
      )}
    </div>
  );
}
