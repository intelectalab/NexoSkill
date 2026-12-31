import { Cancel } from '../../ui/Cancel';
import { useState } from 'react';

import { usePaying } from '../../courses/people/ByHand';
import { asApiError } from '../../http';
import { hrefOf } from '../../router';
import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { useSubmit } from '../../ui/useSubmit';
import { api, type ImportResult } from '../api';
import { texts } from '../texts';
import { ImportOutcome } from './ImportOutcome';

const t = texts.import;

export function ImportStudents({
  staff = false,
  minors = true,
  onLoaded,
  onClose,
}: {
  /** La lista es de docentes y administradores. */
  staff?: boolean;
  /** Si se les pide su fecha de nacimiento y, con ella, la autorización. */
  minors?: boolean;
  onLoaded: () => void;
  onClose: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [signed, setSigned] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  /** Cuántos caben en el plan, si la lista trae más. */
  const [left, setLeft] = useState<number | null>(null);
  /** Ya se avisó que lleva a un curso que se paga por partes. */
  const [free, setFree] = useState(false);
  /** Lleva a un curso por módulos: se elige cómo pagan. */
  const [modules, setModules] = useState(false);
  const [paying, payFields] = usePaying(modules ? 'MODULES' : null);
  const form = useSubmit(async () => {
    if (file === null) return;
    try {
      setResult(
        staff
          ? await api.importStaff(file)
          : await api.importStudents(file, signed || !minors, left !== null, free, paying),
      );
    } catch (e) {
      const { body, code } = asApiError(e);
      if (code === 'PLAN_LIMIT') setLeft((body as { left?: number }).left ?? null);
      if (code === 'ENTERS_FREE' || code === 'CHOOSE_CHARGE') setFree(true);
      if (code === 'CHOOSE_CHARGE') setModules(true);
      throw e;
    }
    onLoaded();
  });

  return (
    <Dialog title={staff ? texts.importStaff.title : t.title} onClose={onClose}>
      {result === null ? (
        <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
          <ol className="list-decimal space-y-1 pl-6">
            {(staff ? texts.importStaff : t).steps.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ol>
          <a
            href={hrefOf(`/api/v1/people/import/${staff ? 'staff/' : ''}template`)}
            download
            className="font-semibold underline"
          >
            {t.template}
          </a>
          {!staff && (
            <details>
              <summary className="min-h-11 cursor-pointer py-2 font-semibold">
                {t.placesTitle}
              </summary>
              <ul className="list-disc space-y-1 pl-6">
                {t.places.map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </details>
          )}
          {form.message && <Notice>{form.message}</Notice>}
          <Field
            label={t.file}
            type="file"
            accept=".xlsx,.csv"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setLeft(null);
              setFree(false);
              setModules(false);
            }}
            error={form.fields.file}
            className="py-2.5"
          />
          {payFields}
          {!staff && minors && (
            <Check
              checked={signed}
              onChange={(e) => setSigned(e.target.checked)}
              error={form.fields.signed}
            >
              {t.signed}
            </Check>
          )}
          <div className="flex flex-wrap gap-3">
            <Button
              type="submit"
              disabled={form.busy || file === null || left === 0}
              reason={
                left === 0
                  ? 'Tu plan ya no tiene cupos libres.'
                  : file === null && 'Falta elegir el archivo con la lista.'
              }
            >
              {form.busy
                ? t.working
                : left
                  ? t.onlyFirst(left)
                  : free && !modules
                    ? t.enterFree
                    : t.submit}
            </Button>
            <Cancel onClose={onClose}>{texts.cancel}</Cancel>
          </div>
        </form>
      ) : (
        <ImportOutcome
          said={
            result.known > 0
              ? `${result.created > 0 ? `${t.created(result.created)} ` : ''}${t.known(result.known)}`
              : (staff ? texts.importStaff : t).created(result.created)
          }
          placed={[
            ...result.sections.map((s) => ({ what: t.section(s.name, s.created), added: s.added })),
            ...result.courses.map((c) => ({ what: t.course(c.title), added: c.added })),
          ]}
          keys={result.keys}
          errors={result.errors}
          onClose={onClose}
        />
      )}
    </Dialog>
  );
}
