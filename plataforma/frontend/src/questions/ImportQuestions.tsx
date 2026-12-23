import { useState } from 'react';

import { hrefOf } from '../router';
import { Button } from '../ui/Button';
import { csv, download } from '../ui/csv';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useSubmit } from '../ui/useSubmit';
import { type Imported, questions } from './api';
import { texts } from './texts';

const t = texts.import;

/** Primero dice qué trae el archivo y qué no; recién con el segundo botón se guarda. */
export function ImportQuestions({
  bank,
  onSaved,
  onReview,
  onClose,
}: {
  bank: string;
  onSaved: () => void;
  onReview: () => void;
  onClose: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [level, setLevel] = useState('2');
  const [unit, setUnit] = useState('');
  const [result, setResult] = useState<Imported | null>(null);
  const send = async (save: boolean) => {
    if (file === null) return;
    setResult(await questions.import(bank, file, level, unit, save));
    if (save) onSaved();
  };
  const check = useSubmit(() => send(false));
  const save = useSubmit(() => send(true));

  if (result === null) {
    return (
      <Dialog title={t.title} onClose={onClose}>
        <form onSubmit={check.onSubmit} className="grid gap-5" noValidate>
          <div className="grid gap-2">
            <p>{t.detail}</p>
            <p className="text-muted">{t.moodle}</p>
            <a
              href={hrefOf('/api/v1/questions/import/template')}
              download
              className="text-brand-ink justify-self-start font-semibold underline"
            >
              {t.template}
            </a>
          </div>
          <Field
            label={t.file}
            hint={t.fileHint}
            type="file"
            accept=".xml,.xlsx,.csv"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            error={check.fields.file}
            className="py-2.5"
          />
          <Field
            label={t.unit}
            hint={t.unitHint}
            value={unit}
            maxLength={150}
            onChange={(e) => setUnit(e.target.value)}
            error={check.fields.unit}
          />
          <Select
            label={t.level}
            options={Object.fromEntries(
              [1, 2, 3, 4, 5].map((n) => [String(n), texts.bank.level(n)]),
            )}
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            error={check.fields.level}
          />
          {check.message && <Notice>{check.message}</Notice>}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={check.busy || file === null}>
              {check.busy ? t.checking : t.check}
            </Button>
            <Button look="plain" onClick={onClose}>
              {texts.cancel}
            </Button>
          </div>
        </form>
      </Dialog>
    );
  }

  const count = result.ready.length;
  const bad = result.errors.map((e) => ({ number: e.number, name: e.name, text: e.message }));
  const pending = result.ready
    .filter((q) => q.notes.length > 0)
    .map((q) => ({ number: q.number, name: q.name, text: q.notes.join(' ') }));
  const problem = save.fields.file ?? save.message;

  return (
    <Dialog title={t.title} onClose={onClose}>
      <div className="grid gap-5">
        <div role="status" className="grid gap-1">
          <p className="text-lg font-semibold">{result.saved ? t.saved(count) : t.found(count)}</p>
          {result.repeated > 0 && <p>{t.repeated(result.repeated)}</p>}
          {result.new_topics.length > 0 && (
            <p className="text-muted">{t.topics(result.new_topics.join(', '))}</p>
          )}
        </div>
        {bad.length > 0 && <Rows title={t.errors(bad.length)} rows={bad} />}
        {pending.length > 0 && <Rows title={t.notes(pending.length)} rows={pending} />}
        {bad.length + pending.length > 0 && (
          <Button
            look="plain"
            className="justify-self-start"
            onClick={() =>
              download(
                t.reportFile,
                csv([
                  t.reportColumns,
                  ...[...bad, ...pending].map((r) => [String(r.number), r.name, r.text]),
                ]),
              )
            }
          >
            {t.report}
          </Button>
        )}
        {problem && <Notice>{problem}</Notice>}
        <div className="flex flex-wrap gap-3">
          {result.saved ? (
            <>
              <Button onClick={onReview}>{t.review}</Button>
              <Button look="plain" onClick={onClose}>
                {texts.close}
              </Button>
            </>
          ) : (
            <>
              {count > 0 && (
                <Button onClick={save.run} disabled={save.busy}>
                  {save.busy ? t.saving : t.save(count)}
                </Button>
              )}
              <Button
                look="plain"
                disabled={save.busy}
                onClick={() => {
                  setFile(null);
                  setResult(null);
                }}
              >
                {t.other}
              </Button>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function Rows({
  title,
  rows,
}: {
  title: string;
  rows: { number: number; name: string; text: string }[];
}) {
  return (
    <section className="grid gap-2">
      <h3 className="font-semibold">{title}</h3>
      <ul
        // Con teclado también se puede recorrer
        tabIndex={0}
        aria-label={title}
        className="border-line divide-line max-h-60 divide-y overflow-y-auto rounded-xl border px-4"
      >
        {rows.map((row) => (
          <li key={row.number} className="py-2 break-words">
            <strong>
              {row.number}. {row.name}
            </strong>
            <br />
            {row.text}
          </li>
        ))}
      </ul>
    </section>
  );
}
