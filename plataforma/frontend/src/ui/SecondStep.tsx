import { Field } from './Field';
import { secondStep as t } from './secondStepTexts';

/** Lo que hace falta la primera vez, para vincular el teléfono. */
export interface PhoneSetup {
  secret: string;
  qr: string;
}

/** Los 6 números del teléfono. La primera vez, también cómo vincularlo. */
export function SecondStep({
  setup,
  code,
  error,
  onChange,
}: {
  setup: PhoneSetup | null;
  code: string;
  error: string | undefined;
  onChange: (code: string) => void;
}) {
  return (
    <>
      {setup && (
        <div className="grid gap-4">
          <ol className="list-decimal space-y-1 pl-6">
            {t.steps.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ol>
          <img
            src={`data:image/svg+xml;utf8,${encodeURIComponent(setup.qr)}`}
            alt={t.qrAlt}
            width={220}
            height={220}
            className="rounded-xl bg-white p-2"
          />
          <p className="text-muted">
            {t.manual} <code className="text-ink font-semibold break-all">{setup.secret}</code>
          </p>
        </div>
      )}
      <Field
        label={t.code}
        hint={setup ? undefined : t.hint}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
        error={error}
        className="text-xl tracking-widest"
        autoFocus={setup === null}
      />
    </>
  );
}
