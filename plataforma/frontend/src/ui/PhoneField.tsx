import { useId } from 'react';

import { countries, country as usual } from '../countries';

/** Un teléfono con su país. Sin el país nadie puede escribirle por WhatsApp, y con el equivocado le llega a otra persona. */
export function PhoneField({
  label,
  value,
  country,
  error,
  autoComplete,
  onChange,
}: {
  label: string;
  value: string;
  /** Vacío: uno de antes, que no dice de qué país es. No se le inventa: se elige, o se escribe otro. */
  country: string;
  error?: string | undefined;
  autoComplete?: string;
  onChange: (next: { phone: string; country: string }) => void;
}) {
  const id = useId();
  // Quien escribe «+34…» ya dijo de qué país es
  const own = value.trim().startsWith('+');
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <div className="flex gap-2">
        {!own && (
          <select
            aria-label={`País del ${label.toLowerCase()}`}
            value={country}
            onChange={(e) => onChange({ phone: value, country: e.target.value })}
            className="bg-surface border-muted min-h-12 w-36 shrink-0 rounded-xl max-sm:w-28 border px-2"
          >
            {country === '' && <option value="">País</option>}
            {Object.entries(countries).map(([code, [name, prefix]]) => (
              <option key={code} value={code}>
                +{prefix} {name}
              </option>
            ))}
          </select>
        )}
        <input
          id={id}
          type="tel"
          autoComplete={autoComplete}
          maxLength={20}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => onChange({ phone: e.target.value, country: country || usual() })}
          className={`bg-surface min-h-12 w-full min-w-0 rounded-xl border px-4 ${error ? 'border-bad' : 'border-muted'}`}
        />
      </div>
      {error && (
        <p id={`${id}-error`} className="text-bad font-semibold">
          {error}
        </p>
      )}
    </div>
  );
}
