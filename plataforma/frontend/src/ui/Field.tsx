import { type LucideIcon, Search } from 'lucide-react';
import { type InputHTMLAttributes, type ReactNode, useId } from 'react';

import { inMoney } from '../money';
import { useSay } from '../template';

export function Field({
  label: said,
  hint,
  error,
  suffix,
  icon: Icon,
  end,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  suffix?: ReactNode;
  /** Dentro del campo, al principio y al final. */
  icon?: LucideIcon;
  end?: ReactNode;
}) {
  const id = useId();
  const say = useSay();
  // «Precio, en soles», en la moneda de la institución, y «alumno» con la palabra que ella usa
  const label = say(inMoney(said));
  const named = props['aria-label'];
  // Buscar se entiende por su lupa: su nombre va adentro y no ocupa otro renglón
  const search = props.type === 'search' && !hint;
  const Drawn = Icon ?? (search ? Search : undefined);
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className={search ? 'sr-only' : 'font-label'}>
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-x-2">
        <div className="relative flex min-w-0 flex-1">
          {Drawn && (
            <Drawn
              aria-hidden="true"
              className="text-muted pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2"
            />
          )}
          <input
            id={id}
            aria-invalid={error ? true : undefined}
            aria-describedby={described || undefined}
            className={`bg-surface min-h-12 w-full min-w-0 rounded-xl border ${Drawn ? 'pl-12' : 'pl-4'} ${end ? 'pr-12' : 'pr-4'} ${error ? 'border-bad' : 'border-muted'} ${className}`}
            {...(search && { placeholder: label })}
            {...props}
            {...(named !== undefined && { 'aria-label': say(inMoney(named)) })}
          />
          {end && <span className="absolute inset-y-0 right-0 grid place-items-center">{end}</span>}
        </div>
        {suffix}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="text-muted">
          {say(hint)}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
