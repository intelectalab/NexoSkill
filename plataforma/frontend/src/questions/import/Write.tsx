import { type ClipboardEvent, Fragment, useEffect, useState } from 'react';

import { asApiError } from '../../http';
import { Button } from '../../ui/Button';
import { Notice } from '../../ui/Notice';
import { Select } from '../../ui/Select';
import { useSubmit } from '../../ui/useSubmit';
import { type Imported, questions } from '../api';
import { texts } from '../texts';
import { ReadyCard, Story, UnreadCard } from './Card';
import { examples } from './examples';
import { fromWord } from './fromWord';
import { Saved } from './Saved';

const t = texts.import.write;
const tag = 'rounded-full px-2.5 py-0.5 text-[15px] font-semibold';

/** Se escribe a un lado y al otro se ve cómo queda: lo lee el mismo lector de los archivos. */
export function Write({
  bank,
  text,
  onText,
  onSaved,
  onDrafts,
}: {
  bank: string;
  text: string;
  onText: (next: string) => void;
  onSaved: () => void;
  onDrafts: () => void;
}) {
  const [level, setLevel] = useState('2');
  const [read, setRead] = useState<{ of: string; result: Imported | null; problem: string | null }>(
    {
      of: '',
      result: null,
      problem: null,
    },
  );
  const [saved, setSaved] = useState(0);
  const [round, setRound] = useState(0);
  const blank = text.trim() === '';
  const example = examples.indexOf(text);

  useEffect(() => {
    if (text.trim() === '') return;
    const controller = new AbortController();
    // Cuando deja de escribir un momento
    const timer = setTimeout(() => {
      questions.import(bank, text, {}, controller.signal).then(
        (result) => setRead({ of: text, result, problem: null }),
        (e: unknown) => {
          if (controller.signal.aborted) return;
          const problem = asApiError(e);
          setRead({
            of: text,
            result: null,
            problem: problem.fields.file ?? problem.fields.text ?? problem.message,
          });
        },
      );
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [bank, text, round]);

  const save = useSubmit(async () => {
    const done = await questions.import(bank, text, { save: true, level });
    setSaved(done.ready.length);
    setRound(round + 1);
    onSaved();
  });

  const paste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = fromWord(e.clipboardData.getData('text/html'));
    const area = e.currentTarget;
    // Sobre el ejemplo sin tocar, lo pegado lo reemplaza
    const [from, to] = example >= 0 ? [0, text.length] : [area.selectionStart, area.selectionEnd];
    if (pasted === null && example < 0) return;
    e.preventDefault();
    change(
      text.slice(0, from) + (pasted ?? e.clipboardData.getData('text/plain')) + text.slice(to),
    );
  };
  const change = (next: string) => {
    setSaved(0);
    onText(next);
  };

  const result = blank ? null : read.result;
  const all = [
    ...(result?.ready ?? []).map((q) => ({ number: q.number, ready: q, wrong: null })),
    ...(result?.errors ?? []).map((q) => ({ number: q.number, ready: null, wrong: q })),
  ].sort((a, b) => a.number - b.number);
  const count = result?.ready.length ?? 0;
  const wrong = result?.errors.length ?? 0;
  const repeated = result?.repeated ?? 0;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <div className="grid min-w-0 gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold">{t.title}</h2>
          <select
            aria-label={t.examples}
            value={example}
            onChange={(e) => change(examples[Number(e.target.value)] ?? text)}
            className="bg-surface border-muted min-h-12 min-w-0 rounded-xl border px-4"
          >
            {example < 0 && <option value={-1}>{t.own}</option>}
            {t.names.map((name, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <textarea
          aria-label={t.label}
          spellCheck={false}
          rows={16}
          maxLength={300000}
          value={text}
          onChange={(e) => change(e.target.value)}
          onPaste={paste}
          className="border-muted bg-surface min-w-0 resize-y rounded-xl border px-4 py-3 font-mono text-[15px] leading-relaxed"
        />
        <details className="border-line bg-surface rounded-xl border px-4">
          <summary className="cursor-pointer py-3 font-bold">{t.more}</summary>
          <table className="mb-3 w-full">
            <tbody>
              {t.rows.map(([sign, meaning]) => (
                <tr key={sign} className="border-line border-t align-top">
                  <th scope="row" className="w-2/5 py-2 pr-3 text-left font-normal">
                    <code className="font-mono text-[15px] break-words">{sign}</code>
                  </th>
                  <td className="py-2">{meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>

      <div className="grid min-w-0 gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold">{t.result}</h2>
          <p role="status" className="flex flex-wrap gap-2">
            {result && <span className={`${tag} bg-ok-soft text-ok`}>{t.ready(count)}</span>}
            {wrong > 0 && <span className={`${tag} bg-warn-soft text-warn`}>{t.wrong(wrong)}</span>}
            {repeated > 0 && <span className={`${tag} bg-soft`}>{t.repeated(repeated)}</span>}
          </p>
        </div>
        {saved > 0 && <Saved count={saved} onDrafts={onDrafts} />}
        {blank && <p className="text-muted">{t.empty}</p>}
        {!blank && read.problem && read.of === text && <Notice>{read.problem}</Notice>}
        {all.map((q, i) => {
          // El caso se muestra una vez, donde empieza
          const before = all.slice(0, i).findLast((x) => x.ready !== null)?.ready?.shown.case ?? '';
          const next = q.ready?.shown.case ?? '';
          const starts = next !== before && next !== '';
          return (
            <Fragment key={q.number}>
              {starts && <Story text={next} />}
              {q.ready ? <ReadyCard question={q.ready} /> : <UnreadCard question={q.wrong} />}
            </Fragment>
          );
        })}
        {example >= 0 && <p className="text-muted">{t.isExample}</p>}
        {example < 0 && count > 0 && (
          <div className="flex flex-wrap items-end gap-3">
            <Select
              label={t.level}
              options={Object.fromEntries(Object.entries(texts.levels))}
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              error={save.fields.level}
            />
            <Button onClick={save.run} disabled={save.busy || read.of !== text}>
              {save.busy ? texts.import.saving : texts.import.save(count)}
            </Button>
          </div>
        )}
        {save.message && <Notice>{save.fields.file ?? save.message}</Notice>}
      </div>
    </div>
  );
}
