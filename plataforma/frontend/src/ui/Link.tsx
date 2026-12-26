import type { AnchorHTMLAttributes } from 'react';

import { hrefOf, navigate } from '../router';

/** Un enlace a otra pantalla de la plataforma: cambia la dirección sin recargar, y Ctrl + clic abre otra pestaña. */
export function Link({
  to,
  open = false,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & {
  to: string;
  /** Qué abrir al llegar: lo escucha `useOpening`. */
  open?: string | false;
}) {
  return (
    <a
      href={hrefOf(to)}
      onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        navigate(to, { open });
      }}
      {...props}
    />
  );
}
