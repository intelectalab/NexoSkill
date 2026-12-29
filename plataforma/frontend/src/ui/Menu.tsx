import { Ellipsis } from 'lucide-react';
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

/**
 * Las acciones de una cosa, en un «⋯». Con el teclado: flechas para moverse y Escape para salir.
 * El panel se dibuja al final de la página, o de su ventana, y no dentro de la tarjeta: así ninguna vecina lo tapa
 * ni lo recorta. Se coloca junto al botón, y se cierra si la página se mueve, para que no quede flotando.
 * Las teclas se atienden solo en el envoltorio: React lleva hasta él lo que ocurre dentro del portal.
 */
export function Menu({
  label,
  actions,
  trigger,
  triggerClass = 'hover:bg-soft grid size-11 place-items-center rounded-full',
}: {
  label: string;
  actions: { label: string; run: () => void }[];
  /** Lo que se toca para abrirlo. Sin esto, el «⋯» de siempre. */
  trigger?: ReactNode;
  triggerClass?: string;
}) {
  const [at, setAt] = useState<{ place: CSSProperties; into: Element } | null>(null);
  const open = at !== null;
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  const show = () => {
    const box = button.current?.getBoundingClientRect();
    if (!box) return;
    // Cerca del borde de abajo se abre hacia arriba
    const up =
      window.innerHeight - box.bottom < actions.length * 44 + 24 && box.top > box.bottom / 2;
    setAt({
      place: {
        ...(up ? { bottom: window.innerHeight - box.top + 4 } : { top: box.bottom + 4 }),
        // En un celular, un botón a la izquierda no saca el panel de la pantalla
        right: Math.max(8, Math.min(window.innerWidth - box.right, window.innerWidth - 232)),
      },
      into: button.current?.closest('dialog') ?? document.body,
    });
  };
  const hide = () => setAt(null);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target)) hide();
    };
    const moved = (e: Event) => {
      if (!panel.current?.contains(e.target as Node)) hide();
    };
    document.addEventListener('pointerdown', away);
    window.addEventListener('scroll', moved, true);
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('scroll', moved, true);
      window.removeEventListener('resize', hide);
    };
  }, [open]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') {
      hide();
      button.current?.focus();
    }
    if (e.key === 'Tab') hide();
    const items = [...(panel.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])];
    const spot = items.indexOf(document.activeElement as HTMLElement);
    const next = {
      ArrowDown: spot + 1,
      ArrowUp: spot - 1 + items.length,
      Home: 0,
      End: items.length - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    items[next % items.length]?.focus();
  };

  return (
    <div className="relative shrink-0" onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={() => (open ? hide() : show())}
        className={triggerClass}
      >
        {trigger ?? <Ellipsis aria-hidden="true" className="size-5" />}
      </button>
      {at &&
        createPortal(
          <div
            ref={panel}
            role="menu"
            aria-label={label}
            style={at.place}
            className="border-line bg-surface fixed z-50 grid max-h-[70vh] min-w-56 overflow-y-auto rounded-xl border p-1.5 shadow-lg"
          >
            {actions.map((action) => (
              <button
                key={action.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  hide();
                  button.current?.focus();
                  action.run();
                }}
                className="hover:bg-soft focus:bg-soft min-h-11 rounded-lg px-3 text-left font-medium"
              >
                {action.label}
              </button>
            ))}
          </div>,
          at.into,
        )}
    </div>
  );
}
