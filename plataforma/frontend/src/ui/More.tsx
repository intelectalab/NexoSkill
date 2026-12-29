import { type ReactNode, useState } from 'react';

/** Lo que casi nunca se cambia, cerrado. Se abre solo si ya tenía algo puesto o si algo de adentro está mal. */
export function More({
  used = false,
  wrong = false,
  children,
}: {
  /** Tiene algo distinto de lo de siempre. Cuenta lo que había al abrir: escribir no lo cierra. */
  used?: boolean;
  wrong?: boolean;
  children: ReactNode;
}) {
  const [open] = useState(used);
  return (
    <details key={String(wrong)} open={open || wrong} className="border-line border-y py-1">
      <summary className="min-h-11 cursor-pointer content-center font-semibold">
        Más opciones
      </summary>
      <div className="grid gap-5 py-3">{children}</div>
    </details>
  );
}
