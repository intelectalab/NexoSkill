import { expect, it } from 'vitest';

/** Todo lo que se dibuja, como texto. */
const files = import.meta.glob<string>(['./**/*.tsx', '!./**/*.test.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
/** Cuántas líneas antes puede estar la caja que la deja deslizar. */
const NEAR = 12;

it('ninguna tabla empuja la página de costado en un teléfono: pasa a bloques o se desliza sola', () => {
  const loose = Object.entries(files).flatMap(([name, text]) => {
    const lines = text.split('\n');
    return lines.flatMap((line, i) => {
      if (!/<table\b/.test(line)) return [];
      // O reparte lo que hay, con las palabras largas partidas
      const blocks = /max-(sm|md):block|\bmd:table\b|\btable-fixed\b/.test(line);
      const slides = lines
        .slice(Math.max(0, i - NEAR), i)
        .some((l) => /overflow-(x-)?auto/.test(l));
      return blocks || slides ? [] : [`${name}:${String(i + 1)}`];
    });
  });
  expect(Object.keys(files).length).toBeGreaterThan(100);
  expect(loose).toEqual([]);
});

/** Un ancho fijo mayor no entra en 360 px: va como máximo, o desde una pantalla más grande. */
const FITS = 320;
it('los juegos de los más pequeños no fijan un ancho mayor que el teléfono', () => {
  const wide = Object.entries(files).flatMap(([name, text]) =>
    name.startsWith('./kids/')
      ? [...text.matchAll(/(?<![-:\w])(?:min-)?w-\[(\d+)px\]/g)]
          .filter((m) => Number(m[1]) > FITS)
          .map((m) => `${name}: ${m[0]}`)
      : [],
  );
  expect(wide).toEqual([]);
});
