import { useState } from 'react';

import { hrefOf } from '../../router';
import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { useSubmit } from '../../ui/useSubmit';
import { api, type ImportResult } from '../api';
import { texts } from '../texts';
import { downloadKeys } from './keysFile';

const t = texts.import;

export function ImportStudents({
  onLoaded,
  onClose,
}: {
  onLoaded: () => void;
  onClose: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [signed, setSigned] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const form = useSubmit(async () => {
    if (file === null) return;
    setResult(await api.importStudents(file, signed));
    onLoaded();
  });

  return (
    <Dialog title={t.title} onClose={onClose}>
      {result === null ? (
        <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
          <ol className="list-decimal space-y-1 pl-6">
            {t.steps.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ol>
          <a
            href={hrefOf('/api/v1/people/import/template')}
            download
            className="font-semibold underline"
          >
            {t.template}
          </a>
          {form.message && <Notice>{form.message}</Notice>}
          <Field
            label={t.file}
            type="file"
            accept=".xlsx,.csv"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            error={form.fields.file}
            className="py-2.5"
          />
          <Check
            checked={signed}
            onChange={(e) => setSigned(e.target.checked)}
            error={form.fields.signed}
          >
            {t.signed}
          </Check>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={form.busy || file === null}>
              {form.busy ? t.working : t.submit}
            </Button>
            <Button look="plain" onClick={onClose}>
              {texts.cancel}
            </Button>
          </div>
        </form>
      ) : (
        <div className="grid gap-5">
          <p role="status" className="text-lg font-semibold">
            {t.created(result.created)}
          </p>
          {result.keys.length > 0 && (
            <div className="grid justify-items-start gap-3">
              <p>{t.keys}</p>
              <Button onClick={() => downloadKeys(result.keys)}>{t.downloadKeys}</Button>
            </div>
          )}
          {result.errors.length > 0 && (
            <div className="grid gap-2">
              <p className="font-semibold">{t.errors(result.errors.length)}</p>
              <ul className="border-line divide-line max-h-72 divide-y overflow-y-auto rounded-xl border px-4">
                {result.errors.map((error) => (
                  <li key={error.row} className="py-2">
                    <strong>
                      {t.row(error.row)}
                      {error.name && ` · ${error.name}`}
                    </strong>
                    <br />
                    {error.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Button look="plain" onClick={onClose}>
            {texts.close}
          </Button>
        </div>
      )}
    </Dialog>
  );
}
