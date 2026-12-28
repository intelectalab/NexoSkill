import { createContext, type ReactNode, useContext } from 'react';

/** El dibujo de la pantalla abierta, el mismo que lleva en el menú. Null: en un espacio de niños no va. */
export const ScreenIcon = createContext<ReactNode>(null);

/** El título de una pantalla, igual en todas: su dibujo del menú y su nombre. */
export function PageTitle({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  const icon = useContext(ScreenIcon);
  return (
    <h1 className={`flex items-center gap-3 text-3xl leading-tight font-bold ${className}`}>
      {icon && (
        <span
          aria-hidden="true"
          className="bg-hero text-accent grid size-11 shrink-0 place-items-center rounded-xl max-sm:size-10 [&_svg]:size-5.5"
        >
          {icon}
        </span>
      )}
      <span className="min-w-0 break-words">{children}</span>
    </h1>
  );
}
