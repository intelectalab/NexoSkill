import type { Image } from '../images';
import { texts } from '../texts';
import type { Template } from './lookOnly';
import type { Thing } from './Stage';

/** Lo que hace en el juego. Al alumno le llega cuáles se tocan o se mueven, nunca cuáles son las correctas. */
export type Role = 'decor' | 'correct' | 'wrong' | 'move' | 'target';

export interface Piece extends Thing {
  key: string;
  role: Role;
  /** Si se arrastra, la clave del lugar donde va. Con un solo lugar no hace falta. */
  to: string | null;
  /** Qué decirle a quien la ponga donde no va. */
  feedback?: string;
}

/** Una lámina que solo se mira: la portada de un curso o una de contenido. */
export interface Scene {
  background: string;
  image: Image | null;
  elements: Thing[];
}

export interface Draft {
  background: string;
  /** Una foto en vez del fondo. */
  image: Image | null;
  elements: Piece[];
  /** Sin decirlo, con sonido. */
  sound?: boolean;
}

let last = 0;
/** No repite las claves que vienen del servidor, que son e0, e1… */
export const newKey = () => `n${String(++last)}`;

type Extra = Partial<Pick<Piece, 'role' | 'to' | 'key' | 'turn' | 'color'>>;
export const draw = (
  code: string,
  x: number,
  y: number,
  size: number,
  extra: Extra = {},
): Piece => ({
  key: newKey(),
  type: 'drawing',
  drawing: code,
  x,
  y,
  size,
  turn: 0,
  role: 'decor',
  to: null,
  ...extra,
});
export const shape = (
  code: string,
  x: number,
  y: number,
  size: number,
  tall: number,
  color = 'blue',
): Piece => ({
  key: newKey(),
  type: 'shape',
  shape: code,
  tall,
  color,
  x,
  y,
  size,
  turn: 0,
  role: 'decor',
  to: null,
});
export const write = (
  text: string,
  x: number,
  y: number,
  size: number,
  extra: Extra & Partial<Pick<Piece, 'plate' | 'font' | 'bold' | 'align' | 'width'>> = {},
): Piece => ({
  key: newKey(),
  type: 'text',
  text,
  color: 'ink',
  plate: false,
  x,
  y,
  size,
  turn: 0,
  role: 'decor',
  to: null,
  ...extra,
});

const answers = (options: string[], right: string) =>
  options.map((text, i) =>
    write(text, 25 + i * 25, 80, 13, {
      plate: true,
      color: ['red', 'blue', 'green'][i] ?? 'ink',
      role: text === right ? 'correct' : 'wrong',
    }),
  );

/** Para no empezar de cero. Cada una trae su indicación, que el docente puede cambiar. */
export const templates: Template[] = [
  {
    name: 'Toca el correcto',
    detail: 'Varios dibujos y uno es la respuesta',
    stem: 'Toca el animal que vive en el agua.',
    make: () => ({
      background: 'meadow',
      image: null,
      elements: [
        draw('sun', 87, 15, 17),
        draw('dog', 20, 66, 23, { role: 'wrong' }),
        draw('fish', 50, 66, 23, { role: 'correct' }),
        draw('cat', 80, 66, 23, { role: 'wrong' }),
      ],
    }),
  },
  {
    name: 'Lleva a su lugar',
    detail: 'Se arrastran cosas a un solo sitio, y algunas sobran',
    stem: 'Lleva las frutas a la canasta.',
    make: () => ({
      background: 'room',
      image: null,
      elements: [
        draw('basket', 50, 74, 34, { role: 'target' }),
        draw('apple', 13, 26, 16, { role: 'move' }),
        draw('ball', 38, 24, 16, { role: 'wrong' }),
        draw('banana', 62, 24, 16, { role: 'move' }),
        draw('grapes', 87, 26, 16, { role: 'move' }),
      ],
    }),
  },
  {
    name: 'Cada uno a su casa',
    detail: 'Hay varios sitios y cada cosa va en uno',
    stem: 'Lleva a cada animal al lugar donde vive.',
    make: () => {
      const [barn, pond, nest] = [newKey(), newKey(), newKey()];
      return {
        background: 'meadow',
        image: null,
        elements: [
          draw('barn', 19, 68, 29, { key: barn, role: 'target' }),
          draw('pond', 50, 76, 29, { key: pond, role: 'target' }),
          draw('nest', 82, 70, 29, { key: nest, role: 'target' }),
          draw('bird', 20, 20, 16, { role: 'move', to: nest }),
          draw('cow', 50, 20, 16, { role: 'move', to: barn }),
          draw('fish', 80, 20, 16, { role: 'move', to: pond }),
        ],
      };
    },
  },
  {
    name: 'Cuenta y elige',
    detail: 'Se cuentan los dibujos y se toca el número',
    stem: '¿Cuántos globos hay? Toca el número.',
    make: () => ({
      background: 'sky',
      image: null,
      elements: [
        draw('balloon', 27, 32, 21),
        draw('balloon', 50, 27, 21),
        draw('balloon', 73, 32, 21),
        ...answers(['2', '3', '4'], '3'),
      ],
    }),
  },
  {
    name: 'Completa la palabra',
    detail: 'Falta una letra y se arrastra a su sitio',
    stem: 'Lleva la letra que falta para escribir «sol».',
    make: () => ({
      background: 'lemon',
      image: null,
      elements: [
        draw('sun', 50, 25, 27),
        write('S', 31, 57, 13, { plate: true }),
        write('?', 50, 57, 13, { plate: true, color: 'blue', role: 'target' }),
        write('L', 69, 57, 13, { plate: true }),
        write('A', 28, 85, 11, { plate: true, color: 'red', role: 'wrong' }),
        write('O', 50, 85, 11, { plate: true, color: 'green', role: 'move' }),
        write('E', 72, 85, 11, { plate: true, color: 'purple', role: 'wrong' }),
      ],
    }),
  },
  {
    name: 'Rotular un diagrama',
    detail: 'Una foto, cuatro sitios marcados y cuatro nombres que se arrastran',
    stem: 'Lleva cada nombre a su lugar.',
    photo: true,
    first: true,
    hint: texts.board.diagramHint,
    make: () => {
      const at = [
        [28, 22],
        [72, 22],
        [28, 55],
        [72, 55],
      ] as const;
      const keys = at.map(() => newKey());
      return {
        background: 'white',
        image: null,
        elements: [
          ...at.map(([x, y], i) =>
            write(String(i + 1), x, y, 7, { plate: true, key: keys[i] ?? '', role: 'target' }),
          ),
          ...at.map(([x], i) =>
            write(`Parte ${String(i + 1)}`, x, i < 2 ? 80 : 93, 6, {
              plate: true,
              color: 'blue',
              role: 'move',
              to: keys[i] ?? null,
            }),
          ),
        ],
      };
    },
  },
];
