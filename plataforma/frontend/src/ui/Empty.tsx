import { type ReactNode, useContext } from 'react';

import { useSay } from '../template';
import { ScreenIcon } from './PageTitle';

/** Todavía no hay nada: lo dice donde irá la lista, con el dibujo de la pantalla. En una ventana, sin otra caja. */
export function Empty({
  title,
  action,
  children,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const say = useSay();
  const icon = useContext(ScreenIcon);
  return (
    <div className="border-line bg-surface grid justify-items-center gap-3 rounded-2xl border border-dashed px-5 py-9 text-center in-[dialog]:border-0 in-[dialog]:bg-transparent in-[dialog]:py-4">
      {icon && (
        <span
          aria-hidden="true"
          className="bg-soft text-muted grid size-12 place-items-center rounded-full [&_svg]:size-6"
        >
          {icon}
        </span>
      )}
      {title && <p className="text-lg font-bold">{say(title)}</p>}
      <p className="text-muted max-w-[48ch]">
        {typeof children === 'string' ? say(children) : children}
      </p>
      {action}
    </div>
  );
}
