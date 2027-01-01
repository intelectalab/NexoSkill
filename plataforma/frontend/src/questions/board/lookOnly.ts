import { isYoung } from '../../theme/level';
import type { Level } from '../../theme/palette';
import { type Draft, draw, newKey, type Piece, type Scene, shape, write } from './draft';

/** Una de la que partir. Las que solo se miran no llevan indicación. */
export interface Template {
  name: string;
  detail: string;
  stem?: string;
  /** Parte de una foto: al elegirla, lo que sigue es ponerla. */
  photo?: boolean;
  /** Lo que sigue después de poner la foto. Sin decirlo, lo de siempre. */
  hint?: string;
  /** A los adultos les sale primero. */
  first?: boolean;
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

/** Sin dibujos infantiles: sirven a cualquier edad. */
const schemes: Template[] = [
  {
    name: 'Foto para rotular',
    detail: 'Tu foto de fondo, con el nombre de cada parte encima',
    photo: true,
    make: () =>
      only(
        'white',
        write('Parte 1', 20, 18, 6, { plate: true }),
        write('Parte 2', 80, 18, 6, { plate: true }),
        write('Parte 3', 20, 86, 6, { plate: true }),
        write('Parte 4', 80, 86, 6, { plate: true }),
      ),
  },
  {
    name: 'Esquema de tres pasos',
    detail: 'Cajas unidas con flechas',
    make: () =>
      only(
        'white',
        write('Título', 50, 16, 8),
        ...[0, 1, 2].flatMap((i) => [
          shape('round', 18 + i * 32, 54, 24, 0.7, ['blue', 'green', 'purple'][i]),
          write(`Paso ${String(i + 1)}`, 18 + i * 32, 54, 5, { color: 'white' }),
          ...(i < 2 ? [shape('arrow', 34 + i * 32, 54, 6, 0.6, 'ink')] : []),
        ]),
      ),
  },
];

/** Las de una lámina de contenido: a los adultos se les ofrecen primero las fotos y los esquemas. */
export const slideTemplatesFor = (level: Level): Template[] =>
  isYoung(level) ? [...slideTemplates, ...schemes] : [...schemes, ...slideTemplates];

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
