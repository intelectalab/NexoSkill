import { type Draft, draw, newKey, type Piece, type Scene, write } from './draft';

/** Una de la que partir. Las que solo se miran no llevan indicación. */
export interface Template {
  name: string;
  detail: string;
  stem?: string;
  make: () => Draft;
}

/** Lo guardado, para seguir editándolo. */
export const toDraft = ({ background, image, elements }: Scene): Draft => ({
  background,
  image,
  elements: elements.map((e): Piece => ({ ...e, key: newKey(), role: 'decor', to: null })),
});
export const toScene = ({ background, image, elements }: Draft): Scene => ({
  background,
  image,
  elements,
});
export const blank = (): Draft => ({ background: 'white', image: null, elements: [] });

const only = (background: string, ...elements: Piece[]): Draft => ({
  background,
  image: null,
  elements,
});

/** Láminas de contenido, de 4 a 3. */
export const slideTemplates: Template[] = [
  {
    name: 'Título y dibujo',
    detail: 'Para empezar un tema',
    make: () => only('lemon', write('Título', 50, 16, 11), draw('sun', 50, 60, 46)),
  },
  {
    name: 'Un dibujo y su nombre',
    detail: 'Una palabra por lámina',
    make: () =>
      only('white', draw('apple', 50, 40, 50), write('Manzana', 50, 86, 11, { plate: true })),
  },
  {
    name: 'Cuatro palabras',
    detail: 'Un grupo de cosas con su nombre',
    make: () =>
      only(
        'mint',
        ...(
          [
            ['cow', 'Vaca', 27, 24],
            ['pig', 'Chancho', 73, 24],
            ['chick', 'Pollito', 27, 70],
            ['rabbit', 'Conejo', 73, 70],
          ] as const
        ).flatMap(([code, name, x, y]) => [
          draw(code, x, y, 24),
          write(name, x, y + 21, 6, { plate: true }),
        ]),
      ),
  },
  {
    name: 'Comparar dos cosas',
    detail: 'Una al lado de la otra, con una pregunta',
    make: () =>
      only(
        'sky',
        write('¿En qué se parecen?', 50, 13, 8),
        draw('dog', 27, 50, 38),
        draw('cat', 73, 50, 38),
        write('Perro', 27, 87, 8, { plate: true }),
        write('Gato', 73, 87, 8, { plate: true }),
      ),
  },
  {
    name: 'Paso a paso',
    detail: 'Tres momentos en orden',
    make: () =>
      only(
        'white',
        write('Así crece una flor', 50, 14, 8),
        ...(['rain', 'leaf', 'flower'] as const).flatMap((code, i) => [
          draw(code, 20 + i * 30, 48, 25),
          write(String(i + 1), 20 + i * 30, 82, 10, {
            plate: true,
            color: ['blue', 'green', 'red'][i] ?? 'ink',
          }),
        ]),
      ),
  },
];

/** Portadas, el doble de anchas que altas, con el nombre del curso ya puesto. */
export function coverTemplates(course: string): Template[] {
  const title = course.trim().slice(0, 60) || 'Título';
  const size = title.length <= 16 ? 9 : title.length <= 32 ? 7 : 5;
  return [
    {
      name: 'Dibujo y título',
      detail: 'Un dibujo grande arriba',
      make: () => only('sky', draw('book', 50, 34, 27), write(title, 50, 82, size)),
    },
    {
      name: 'Paisaje',
      detail: 'El título sobre el campo',
      make: () =>
        only(
          'meadow',
          draw('sun', 92, 15, 11),
          draw('tree', 14, 71, 17),
          draw('house', 86, 72, 17),
          write(title, 50, 36, size, { plate: true }),
        ),
    },
    {
      name: 'Tres dibujos',
      detail: 'Lo que se verá en el curso',
      make: () =>
        only(
          'lemon',
          write(title, 50, 21, size),
          draw('pencil', 22, 67, 22),
          draw('book', 50, 67, 22),
          draw('backpack', 78, 67, 22),
        ),
    },
    {
      name: 'Solo el título',
      detail: 'Letras claras de noche',
      make: () => only('night', write(title, 50, 40, size, { color: 'white' })),
    },
  ];
}
