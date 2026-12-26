/** Las medidas de la imagen de un curso. */
export const WIDTH = 1280;
export const HEIGHT = 720;
/** Tan ancha como una portada: no hay nada que elegir. */
export const fitsWide = (ratio: number) => Math.abs(ratio - WIDTH / HEIGHT) < 0.03;

export const between = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Qué parte de la foto se ve en un cuadro de 16 por 9: `x` e `y` van de 0 a 1 en lo que sobra. */
export function areaOf(width: number, height: number, zoom: number, x: number, y: number) {
  const scale = Math.max(WIDTH / width, HEIGHT / height) * zoom;
  const w = WIDTH / scale;
  const h = HEIGHT / scale;
  return { left: (width - w) * x, top: (height - h) * y, width: w, height: h };
}
