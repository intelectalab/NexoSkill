import { useState } from 'react';

import type { Door } from './api';

/** El logo de la institución o, si no tiene, su inicial. */
export function DoorMark({ door }: { door: Door }) {
  const [failed, setFailed] = useState<string | null>(null);
  const box = 'size-12 shrink-0 rounded-lg';
  return door.logo !== null && failed !== door.logo ? (
    <img
      src={door.logo}
      alt=""
      onError={() => setFailed(door.logo)}
      className={`${box} border-line border bg-white object-contain p-1`}
    />
  ) : (
    <span
      aria-hidden="true"
      className={`${box} bg-surface border-line font-display border grid place-items-center text-xl font-bold`}
    >
      {[...door.name][0]?.toUpperCase()}
    </span>
  );
}
