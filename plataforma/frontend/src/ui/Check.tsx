import { type InputHTMLAttributes, type ReactNode, useId } from 'react';

export function Check({
  error,
  children,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { error?: string | undefined; children: ReactNode }) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label className="flex min-h-11 items-start gap-3">
        <input
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? id : undefined}
          className="accent-brand mt-0.5 size-6 shrink-0"
          {...props}
        />
        <span>{children}</span>
      </label>
      {error && (
        <p id={id} className="text-bad font-semibold">
          {error}
        </p>
      )}
    </div>
  );
}
