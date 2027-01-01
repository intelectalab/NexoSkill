import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import type { Code } from './code';
import { texts } from './texts';

const t = texts.basic;

/** «Código del curso»: viene propuesto, se corrige encima y dice al escribirlo si otro curso ya lo usa. */
export function CodeField({
  code,
  asks = false,
  error,
  onWrite = code.write,
}: {
  code: Code;
  /** Un curso de antes, sin código: el propuesto todavía no está confirmado. */
  asks?: boolean;
  error?: string | undefined;
  onWrite?: (value: string) => void;
}) {
  const { taken } = code;
  return (
    <div className="grid content-start justify-items-start gap-2">
      <div className="w-full">
        <Field
          label={t.code}
          hint={asks ? t.codeAsk : t.codeHint}
          value={code.value}
          maxLength={30}
          autoComplete="off"
          required
          onChange={(e) => onWrite(e.target.value)}
          error={taken ? t.codeTaken : error}
        />
      </div>
      {asks && code.value !== '' && (
        <Button look="plain" onClick={() => onWrite(code.value)}>
          {t.useThis}
        </Button>
      )}
      {taken && (
        <Button look="plain" onClick={() => onWrite(taken)}>
          {t.useCode(taken)}
        </Button>
      )}
    </div>
  );
}
