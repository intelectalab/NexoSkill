import { useState } from 'react';

import { Short } from '../ai/Short';
import { drawing } from '../questions/board/catalog';
import { DrawingPicker } from '../questions/board/DrawingPicker';
import type { Level } from '../theme/palette';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { writeBlock } from '../ui/text/write';
import { TextArea } from '../ui/TextArea';
import { TextEditor } from '../ui/TextEditor';
import { useSubmit } from '../ui/useSubmit';
import {
  examples,
  type MaterialDraft,
  type MaterialKind,
  type MaterialOrder,
  materialsOf,
  readersOf,
} from './materials';
import { texts } from './texts';

const t = texts.material;

/** «Crear material con IA»: el pedido y su borrador, que el docente siempre revisa antes de agregarlo. */
export function MaterialDialog({
  level,
  initial = null,
  failed = null,
  write,
  credits,
  onQuestions,
  onAdd,
  onClose,
}: {
  level: Level;
  /** Un borrador que ya estaba pedido. */
  initial?: (MaterialDraft & { kind: MaterialKind }) | null;
  /** Por qué no salió el que estaba pedido. */
  failed?: string | null;
  write: (order: MaterialOrder) => Promise<MaterialDraft>;
  /** Lo que cuesta cada extensión y lo que le queda a la institución. */
  credits: { cost: Record<MaterialOrder['length'], number>; left: number };
  /** Sin esto, se escribe para un texto que ya está abierto: no hay preguntas ni curso adonde agregarlo. */
  onQuestions?: (() => void) | undefined;
  onAdd: (material: MaterialDraft, kind: MaterialKind) => Promise<void>;
  onClose: () => void;
}) {
  const kinds = materialsOf[level].filter((k) => k !== 'QUESTIONS' || onQuestions);
  const readers = readersOf[level];
  const [order, setOrder] = useState<MaterialOrder>({
    kind: initial?.kind ?? kinds[0] ?? 'LESSON',
    topic: '',
    reader: readers[0] ?? '',
    length: 'SHORT',
    source: '',
  });
  const [draft, setDraft] = useState<MaterialDraft | null>(initial);
  const [noTopic, setNoTopic] = useState(false);
  // En el jardín cada material lleva su dibujo; la sesión de clase es para quien dicta
  const illustrated = level === 'KINDER' && order.kind !== 'PLAN';
  const picture =
    illustrated && draft?.drawing
      ? writeBlock({
          type: 'image',
          ref: `dibujo:${draft.drawing}`,
          alt: drawing(draft.drawing).name,
          size: 'mediana',
          place: 'centro',
          credit: '',
        })
      : null;
  const ask = useSubmit(async () => setDraft(await write(order)));
  const add = useSubmit(async () => {
    if (!draft) return;
    const { title, text } = draft;
    await onAdd({ title, text: picture === null ? text : `${picture}\n\n${text}` }, order.kind);
  });
  const change = (next: Partial<MaterialOrder>) => setOrder({ ...order, ...next });
  const pick = (kind: MaterialKind) => (kind === 'QUESTIONS' ? onQuestions?.() : change({ kind }));
  const cost = credits.cost[order.length];

  if (draft)
    return (
      <Dialog title={t.title} onClose={onClose} wide>
        <form onSubmit={add.onSubmit} noValidate className="grid gap-5">
          <p className="bg-soft rounded-xl px-4 py-3">
            <strong>{t.draft}</strong> {t.review}
          </p>
          {onQuestions && (
            <Field
              label={t.name}
              value={draft.title}
              maxLength={90}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              error={add.fields.title}
            />
          )}
          {illustrated && (
            <details className="border-line rounded-xl border px-4 py-2">
              <summary className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
                {draft.drawing && (
                  <img
                    src={drawing(draft.drawing).url}
                    alt={drawing(draft.drawing).name}
                    className="border-line size-16 rounded-lg border bg-white p-1"
                  />
                )}
                {t.drawing}
              </summary>
              <p className="text-muted py-2">{t.drawingHint}</p>
              <DrawingPicker
                value={draft.drawing ?? null}
                onPick={(code) =>
                  setDraft({ ...draft, drawing: code === draft.drawing ? null : code })
                }
              />
            </details>
          )}
          <TextEditor
            size="full"
            label={t.content}
            rows={13}
            maxLength={20000}
            value={draft.text}
            onChange={(text) => setDraft({ ...draft, text: text })}
            error={add.fields.text}
          />
          {add.message && <Notice>{add.message}</Notice>}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={add.busy}>
              {onQuestions ? t.add : t.insert}
            </Button>
            <Button look="plain" onClick={() => setDraft(null)}>
              {t.change}
            </Button>
          </div>
        </form>
      </Dialog>
    );

  return (
    <Dialog title={t.title} onClose={onClose} wide>
      <form
        noValidate
        className="grid gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          const empty = order.topic.trim().length < 3;
          setNoTopic(empty);
          if (!empty) ask.run();
        }}
      >
        <fieldset className="grid gap-2">
          <legend className="mb-2 font-bold">{t.what}</legend>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {kinds.map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={order.kind === kind}
                onClick={() => pick(kind)}
                className="border-line aria-pressed:border-brand-ink aria-pressed:bg-soft grid content-start gap-1 rounded-xl border-2 px-4 py-3 text-left leading-snug"
              >
                <span className="font-bold">{t.kinds[kind][0]}</span>
                <span className="text-muted text-[0.9375rem]">{t.kinds[kind][1]}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <Field
          label={t.topic}
          value={order.topic}
          maxLength={140}
          placeholder={t.topics[level]}
          onChange={(e) => change({ topic: e.target.value })}
          error={noTopic ? t.noTopic : ask.fields.topic}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            label={t.reader}
            options={Object.fromEntries(readers.map((r) => [r, r]))}
            value={order.reader}
            onChange={(e) => change({ reader: e.target.value })}
          />
          <Select
            label={t.length}
            options={t.lengths}
            value={order.length}
            onChange={(e) => change({ length: e.target.value as MaterialOrder['length'] })}
          />
        </div>
        <TextArea
          label={t.source}
          hint={t.privacy}
          placeholder={t.sourcePlaceholder}
          rows={3}
          maxLength={12000}
          value={order.source}
          onChange={(e) => change({ source: e.target.value })}
        />
        {credits.left >= cost ? (
          <p className="font-semibold">{t.cost(cost, credits.left - cost)}</p>
        ) : (
          <Short
            problem={{ limit: false, message: t.short(cost, credits.left), need: cost }}
            onClose={onClose}
          />
        )}
        {failed && !ask.busy && !ask.message && <Notice>{failed}</Notice>}
        {ask.message && <Notice>{ask.message}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={ask.busy || credits.left < cost}>
            {ask.busy ? t.writing : t.create}
          </Button>
          <Button
            look="plain"
            onClick={() => {
              if (order.kind !== 'QUESTIONS') setDraft(examples[order.kind]);
            }}
          >
            {t.example}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
