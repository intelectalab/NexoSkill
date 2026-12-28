import { Button } from '../../ui/Button';
import type { ImportResult } from '../api';
import { texts } from '../texts';
import { downloadKeys } from './keysFile';

const t = texts.import;

/** Qué pasó con una lista: las claves que hay que entregar y las filas que faltan corregir. */
export function ImportOutcome({
  said,
  placed = [],
  keys,
  errors,
  onClose,
}: Pick<ImportResult, 'keys' | 'errors'> & {
  said: string;
  /** A dónde entraron, si la lista lo decía. */
  placed?: { what: string; added: number }[];
  onClose: () => void;
}) {
  return (
    <div className="grid gap-5">
      <p role="status" className="text-lg font-semibold">
        {said}
      </p>
      {placed.length > 0 && (
        <div className="grid gap-2">
          <p className="font-semibold">{t.placed}</p>
          <ul className="border-line divide-line max-h-60 divide-y overflow-y-auto rounded-xl border px-4">
            {placed.map(({ what, added }) => (
              <li key={what} className="flex flex-wrap justify-between gap-x-4 py-2">
                <span className="min-w-0 break-words">{what}</span>
                <span className="text-muted">{t.entered(added)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {keys.length > 0 && (
        <div className="grid justify-items-start gap-3">
          <p>{t.keys}</p>
          <Button onClick={() => downloadKeys(keys)}>{t.downloadKeys}</Button>
        </div>
      )}
      {errors.length > 0 && (
        <div className="grid gap-2">
          <p className="font-semibold">{t.errors(errors.length)}</p>
          <ul className="border-line divide-line max-h-72 divide-y overflow-y-auto rounded-xl border px-4">
            {errors.map((error) => (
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
  );
}
