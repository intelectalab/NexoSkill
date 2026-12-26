/** Un punto de un trazo, en una hoja de 100 por 100. */
export type Point = readonly [x: number, y: number];

const arc = (x: number, y: number, radius: number, from: number, to: number, steps = 14): Point[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const angle = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
  });

const line = (...corners: Point[]): Point[] =>
  corners.slice(1).flatMap((to, i) => {
    const from = corners[i] ?? to;
    return Array.from({ length: 7 }, (_, step): Point => [
      from[0] + ((to[0] - from[0]) * step) / 6,
      from[1] + ((to[1] - from[1]) * step) / 6,
    ]);
  });

/** Por dónde pasa el dedo: cada figura en uno o más trazos, en el orden en que se escribe. */
export const traces = {
  '1': [line([36, 30], [52, 14], [52, 86])],
  '2': [[...arc(50, 34, 20, 190, 380), ...line([66, 46], [32, 84], [70, 84])]],
  '3': [[...arc(48, 32, 17, 200, 430), ...arc(48, 66, 19, 290, 510)]],
  '4': [line([60, 14], [28, 62], [76, 62]), line([60, 40], [60, 88])],
  O: [arc(50, 50, 34, -90, 270, 22)],
  U: [[...line([24, 16], [24, 56]), ...arc(50, 56, 26, 180, 0, 12), ...line([76, 56], [76, 16])]],
  A: [line([22, 86], [50, 14], [78, 86]), line([33, 60], [67, 60])],
  E: [line([72, 16], [30, 16], [30, 84], [72, 84]), line([30, 50], [64, 50])],
  I: [line([50, 14], [50, 86])],
} satisfies Record<string, Point[][]>;
export type Glyph = keyof typeof traces;

/** Qué tan cerca hay que pasar: un dedo pequeño sobre una tableta no es exacto. */
const NEAR = 12;

/** Hasta dónde llega el trazo si el dedo está ahí. Avanza en orden: no se puede saltar al final. */
export function follow(stroke: Point[], reached: number, [x, y]: Point): number {
  let next = reached;
  for (let i = 0; i < 3; i++) {
    const point = stroke[next];
    if (!point || Math.hypot(point[0] - x, point[1] - y) >= NEAR) break;
    next++;
  }
  return next;
}
