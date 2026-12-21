import { type PointerEvent, useRef, useState } from 'react';

/** Se mueve más de esto y ya es un arrastre, no un toque. */
const DRAG_PX = 6;

/**
 * Fichas que van en espacios. Tres formas de hacer lo mismo: arrastrar con el mouse o el dedo,
 * tocar la ficha y luego el espacio, o el teclado, que recorre los mismos botones.
 */
export function useChips(
  slots: Record<string, string>,
  onChange: (next: Record<string, string>) => void,
) {
  const [held, setHeld] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ chip: string; x: number; y: number } | null>(null);
  const dragged = useRef(false);

  const without = (chip: string) =>
    Object.fromEntries(Object.entries(slots).filter(([, c]) => c !== chip));
  const put = (chip: string, slot: string) => {
    onChange({ ...without(chip), [slot]: chip });
    setHeld(null);
  };
  const takeOut = (chip: string) => {
    onChange(without(chip));
    setHeld(null);
  };

  const onPointerDown = (chip: string) => (down: PointerEvent) => {
    dragged.current = false;
    if (down.button !== 0) return;
    const move = (e: globalThis.PointerEvent) => {
      const [x, y] = [e.clientX - down.clientX, e.clientY - down.clientY];
      if (!dragged.current && Math.hypot(x, y) < DRAG_PX) return;
      dragged.current = true;
      setDrag({ chip, x, y });
    };
    const end = (e: globalThis.PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      setDrag(null);
      if (!dragged.current || e.type === 'pointercancel') return;
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-slot]');
      const slot = target?.getAttribute('data-slot');
      if (slot) put(chip, slot);
      else takeOut(chip);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  return {
    held,
    chipProps: (chip: string) => ({
      onPointerDown: onPointerDown(chip),
      style:
        drag?.chip === chip
          ? {
              transform: `translate(${String(drag.x)}px, ${String(drag.y)}px)`,
              zIndex: 10,
              pointerEvents: 'none' as const,
            }
          : undefined,
    }),
    /** Toca una ficha suelta: la toma, o la deja si ya la tenía. */
    pick: (chip: string) => {
      if (!dragged.current) setHeld(held === chip ? null : chip);
    },
    /** Toca un espacio: pone la ficha que tenía tomada o devuelve la que había. */
    tapSlot: (slot: string) => {
      if (dragged.current) return;
      const current = slots[slot];
      if (held) put(held, slot);
      else if (current) takeOut(current);
    },
  };
}
