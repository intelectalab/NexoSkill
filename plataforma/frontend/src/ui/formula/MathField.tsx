import { type ComponentType, useState } from 'react';

import { known } from './load';
import type { MathBoxProps } from './MathBox';

/** La casilla del editor visual. Solo después de que `useMath` diga «ready». */
export function MathField(props: MathBoxProps) {
  const [Box] = useState<ComponentType<MathBoxProps> | null>(() => known.box);
  return Box && <Box {...props} />;
}
