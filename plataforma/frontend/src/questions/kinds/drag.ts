import type { PointerEvent } from 'react';

/** Arrastrar sobre un dibujo. Recibe dónde está el dedo, de 0 a 1 en cada lado, y si acaba de tocar. */
export function onDrag(move: ((x: number, y: number, first: boolean) => void) | undefined) {
  if (move === undefined) return {};
  const handle = (e: PointerEvent<SVGSVGElement>) => {
    const first = e.type === 'pointerdown';
    if (!first && e.buttons === 0) return;
    if (first) e.currentTarget.setPointerCapture(e.pointerId);
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    const part = (at: number) => Math.max(0, Math.min(1, at));
    move(part((e.clientX - box.left) / box.width), part((e.clientY - box.top) / box.height), first);
  };
  return {
    onPointerDown: handle,
    onPointerMove: handle,
    style: { touchAction: 'none', cursor: 'move' },
  } as const;
}
