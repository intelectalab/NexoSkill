import { createContext, type ReactNode, useContext, useState } from 'react';
import { createPortal } from 'react-dom';

import { useSay } from '../template';
import { HeadContext } from './head';

/** El dibujo de la pantalla abierta, el mismo que lleva en el menú. Null: en un espacio de niños no va. */
export const ScreenIcon = createContext<ReactNode>(null);

/** Cómo se llama en el menú la pantalla abierta. */
export const ScreenName = createContext<string | null>(null);

/** El título de una pantalla que en cada institución se llama distinto: el mismo nombre que se tocó en el menú. */
export function MenuTitle({ children }: { children: string }) {
  return <PageTitle>{useContext(ScreenName) ?? children}</PageTitle>;
}

/** Quien dibuja una pantalla lo pone alrededor: así una parte de adentro llena el encabezado de arriba. */
export function Head({ children }: { children: ReactNode }) {
  const [note, setNote] = useState<HTMLElement | null>(null);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  return <HeadContext value={{ note, actions, setNote, setActions }}>{children}</HeadContext>;
}

/** El encabezado de una pantalla, igual en todas: su dibujo, su nombre, para qué sirve y, a la derecha, sus botones. */
export function PageTitle({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  const icon = useContext(ScreenIcon);
  const places = useContext(HeadContext);
  return (
    <div className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-3 ${className}`}>
      <div className="flex min-w-0 items-center gap-3">
        {icon && (
          <span
            aria-hidden="true"
            className="bg-hero text-accent grid size-11 shrink-0 place-items-center self-start rounded-xl max-sm:size-10 [&_svg]:size-5.5"
          >
            {icon}
          </span>
        )}
        <div className="grid min-w-0">
          <h1 className="text-2xl leading-tight font-bold break-words sm:text-3xl">{children}</h1>
          <div ref={places?.setNote} className="text-muted max-w-[100ch] empty:hidden" />
        </div>
      </div>
      <div
        ref={places?.setActions}
        className="flex flex-wrap items-center gap-2.5 empty:hidden max-sm:w-full"
      />
    </div>
  );
}

/** Para qué sirve la pantalla, en una línea bajo su título. */
export function PageNote({ children }: { children: ReactNode }) {
  const place = useContext(HeadContext)?.note;
  const say = useSay();
  const text = <p>{typeof children === 'string' ? say(children) : children}</p>;
  return place ? createPortal(text, place) : <div className="text-muted">{text}</div>;
}

/** Los botones de la pantalla, en la misma fila del título. */
export function PageActions({ children }: { children: ReactNode }) {
  const place = useContext(HeadContext)?.actions;
  return place ? (
    createPortal(children, place)
  ) : (
    <div className="flex flex-wrap items-center gap-2.5">{children}</div>
  );
}
