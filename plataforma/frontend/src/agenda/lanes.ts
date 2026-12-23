import type { Block } from './schedule';

export const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));

/** 1 es lunes, como en el servidor. */
export const weekdayOf = (date: Date) => date.getDay() || 7;

export interface Placed {
  block: Block;
  lane: number;
  lanes: number;
}

/** Los bloques de un día. Los que se cruzan van uno al lado del otro. */
export function lanes(day: Block[]): Placed[] {
  const placed: Placed[] = [];
  let group: Placed[] = [];
  let ends: number[] = [];
  const close = () => {
    for (const p of group) p.lanes = ends.length;
    placed.push(...group);
    group = [];
    ends = [];
  };
  for (const block of [...day].sort((a, b) => minutes(a.starts) - minutes(b.starts))) {
    const from = minutes(block.starts);
    if (ends.length > 0 && ends.every((end) => end <= from)) close();
    const free = ends.findIndex((end) => end <= from);
    const lane = free === -1 ? ends.length : free;
    ends[lane] = minutes(block.ends);
    group.push({ block, lane, lanes: 1 });
  }
  close();
  return placed;
}
