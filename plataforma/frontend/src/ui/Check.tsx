import { type InputHTMLAttributes, type ReactNode, useId } from 'react';

import { useSay } from '../template';

export function Check({
  error,
  hint,
  children,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  error?: string | undefined;
  /** Cuándo conviene marcarla, debajo. */
  hint?: string | undefined;
  children: ReactNode;
}) {
  const say = useSay();
  const id = useId();
  return (
    <div className="grid gap-1">
      <label className="flex min-h-11 items-start gap-3">
        <input
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={
            [hint && `${id}-hint`, error && id].filter(Boolean).join(' ') || undefined
          }
          className="accent-brand mt-0.5 size-6 shrink-0"
          {...props}
        />
        <span>{typeof children === 'string' ? say(children) : children}</span>
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-muted -mt-2 pl-9">
          {say(hint)}
        </p>
      )}
      {error && (
        <p id={id} className="text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
