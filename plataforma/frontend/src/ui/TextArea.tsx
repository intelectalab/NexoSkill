import { type TextareaHTMLAttributes, useId } from 'react';

import { useSay } from '../template';

export function TextArea({
  label,
  hint,
  error,
  className = '',
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
}) {
  const say = useSay();
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="font-semibold">
        {say(label)}
      </label>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={described || undefined}
        className={`bg-surface rounded-xl border px-4 py-3 ${error ? 'border-bad' : 'border-muted'} ${className}`}
        {...props}
      />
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
