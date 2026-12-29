import { type ButtonHTMLAttributes, useId } from 'react';

const looks = {
  main: 'bg-brand text-on-brand enabled:hover:brightness-110',
  plain: 'border-line bg-surface border-2 enabled:hover:bg-soft',
};
/** Apagado se ve apagado, pero se lee: no se atenúa el texto. */
const off =
  'disabled:bg-soft disabled:text-muted disabled:border-transparent disabled:cursor-default';

/** Lleva a lo que falta: a un campo por su nombre visible, dentro de la misma ventana o página. */
function reach(from: HTMLElement, label: string): void {
  const place = from.closest('dialog, form, main') ?? document;
  const named = [...place.querySelectorAll('label')].find((l) =>
    (l.textContent ?? '').trim().startsWith(label),
  );
  const field = named?.control ?? place.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  field?.scrollIntoView({ block: 'center' });
  field?.focus();
}

export function Button({
  look = 'main',
  type = 'button',
  className = '',
  reason,
  needs,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  look?: keyof typeof looks;
  /** Por qué está apagado. Se dice debajo. */
  reason?: string | false | null | undefined;
  /** El nombre del campo que falta: al tocar el motivo, el foco va ahí. */
  needs?: string | undefined;
}) {
  const id = useId();
  const told = props.disabled && reason ? reason : null;
  // Con motivo posible, el botón no cambia de lugar al encenderse: quien lo tenía en foco no lo pierde
  const button = (
    <button
      type={type}
      aria-describedby={told ? id : undefined}
      className={`rounded-button min-h-11 px-5 font-semibold enabled:active:translate-y-px ${looks[look]} ${off} ${className}`}
      {...props}
    />
  );
  if (reason === undefined) return button;
  return (
    <span className="grid justify-items-start gap-1">
      {button}
      {told === null ? null : needs ? (
        <button
          type="button"
          id={id}
          onClick={(e) => reach(e.currentTarget, needs)}
          className="text-bad min-h-6 text-left text-[0.9375rem] font-semibold underline"
        >
          {told}
        </button>
      ) : (
        <span id={id} className="text-bad text-[0.9375rem] font-semibold">
          {told}
        </span>
      )}
    </span>
  );
}
