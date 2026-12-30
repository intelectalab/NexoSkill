import type { GradesSummary } from './api';

/** «13.5 de 20» sin el «de 20». */
export const bare = (grade: string) => grade.replace(/ de [\d.,]+$/, '');

/** Los tramos de la escala, con su nombre. Con letras, varios tramos llevan la misma: se juntan. */
export function bandsOf({ bands }: GradesSummary) {
  const out: { name: string; passing: number; count: number }[] = [];
  for (const b of bands) {
    const name = b.from === bare(b.from) ? b.from : `${bare(b.from)}–${bare(b.to)}`;
    const last = out.at(-1);
    if (last?.name === name) {
      last.count += b.count;
      last.passing += b.passing;
    } else out.push({ name, passing: b.passing, count: b.count });
  }
  return out;
}
