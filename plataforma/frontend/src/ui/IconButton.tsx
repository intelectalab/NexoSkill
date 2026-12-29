import type { LucideIcon } from 'lucide-react';

/** Un botón que es solo su dibujo: su nombre se lee al pasar por encima y en un lector de pantalla. */
export function IconButton({
  label,
  icon: Icon,
  onClick,
  disabled,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="text-muted hover:bg-soft hover:text-ink grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-30"
    >
      <Icon aria-hidden="true" className="size-5" />
    </button>
  );
}
