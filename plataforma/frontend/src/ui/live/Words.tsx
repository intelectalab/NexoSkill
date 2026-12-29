import { useEffect, useRef } from 'react';

/**
 * Un texto que se escribe en su sitio, con su misma letra y su mismo tamaño. Un renglón igual, que no se ve, le da el
 * alto: así crece solo.
 */
export function Words({
  label,
  value,
  placeholder,
  maxLength,
  multiline = false,
  invalid = false,
  className = '',
  onChange,
}: {
  /** Lo que oye quien no lo ve. */
  label: string;
  value: string;
  placeholder: string;
  maxLength: number;
  /** Con Intro baja de renglón; si no, termina. */
  multiline?: boolean;
  invalid?: boolean;
  className?: string;
  onChange: (text: string) => void;
}) {
  return (
    <span
      className={`outline-brand-ink/60 relative inline-grid max-w-full min-w-24 rounded-md outline-offset-4 hover:outline-2 hover:outline-dashed has-focus:outline-2 has-focus:outline-solid ${invalid ? 'outline-bad outline-2 outline-dashed' : ''} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`invisible col-start-1 row-start-1 min-w-0 break-words whitespace-pre-wrap ${multiline ? 'w-full' : ''}`}
      >
        {`${value || placeholder} `}
      </span>
      <textarea
        aria-label={label}
        aria-invalid={invalid || undefined}
        rows={1}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(e) => onChange(multiline ? e.target.value : e.target.value.replace(/\n/g, ' '))}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || (e.key === 'Enter' && !multiline)) {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        className="col-start-1 row-start-1 h-full w-0 min-w-full resize-none overflow-hidden bg-transparent p-0 text-start break-words [color:inherit] [font:inherit] [letter-spacing:inherit] outline-none placeholder:text-current placeholder:opacity-60"
      />
    </span>
  );
}

/** Pone el foco en lo que se acaba de abrir. */
export function useReach<T extends HTMLElement>(open: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (open) ref.current?.querySelector<HTMLElement>('[contenteditable=true],textarea')?.focus();
  }, [open]);
  return ref;
}
