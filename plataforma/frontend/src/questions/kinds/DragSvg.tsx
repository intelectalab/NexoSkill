import type { SVGProps } from 'react';

import { onDrag } from './drag';

/** Un dibujo que se puede arrastrar. */
export function DragSvg({
  onMove,
  ...props
}: Omit<SVGProps<SVGSVGElement>, 'onDrag'> & { onMove?: Parameters<typeof onDrag>[0] }) {
  return <svg {...props} {...onDrag(onMove)} />;
}
