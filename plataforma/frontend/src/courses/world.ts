import type { Level } from '../theme/palette';
import { levelOfStudents } from '../theme/level';
import type { ItemType } from './api';

/** Cada curso tiene un color fijo, y en kinder también un dibujo. Los elige quien enseña; si no, salen de su identificador. */
export const worldColors = [
  'bg-world-1',
  'bg-world-2',
  'bg-world-3',
  'bg-world-4',
  'bg-world-5',
] as const;
const usual = ['star', 'balloon', 'sun', 'rainbow', 'flower', 'butterfly', 'fish', 'apple'];

/** Donde estudian grandes, cosas de estudio. */
const grown = ['book', 'pencil', 'clock', 'key', 'leaf', 'mountain', 'star', 'backpack'];

const number = (id: string) =>
  [...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7);

interface World {
  id: string;
  world?: number | null | undefined;
  drawing?: string | null | undefined;
}
/** Del 1 al 5. */
export const worldOf = ({ id, world }: World) => world ?? (number(id) % worldColors.length) + 1;
export const colorOf = (course: World) => worldColors[worldOf(course) - 1] ?? worldColors[0];
export const drawingOf = ({ id, drawing }: World) => {
  const list = levelOfStudents() === 'KINDER' ? usual : grown;
  return drawing ?? list[number(id) % list.length] ?? 'star';
};

/** Lo que puede llevar un curso de kinder. El servidor tampoco publica otra cosa. */
const forChildren: ItemType[] = [
  'LABEL',
  'TEXT',
  'AUDIO',
  'BOOK',
  'SLIDES',
  'ACTIVITY',
  'WALL',
  'TASK',
];
/** Los juegos que un niño resuelve sin leer ni escribir. */
const playable = ['drag_classify', 'memory_pairs', 'find_image'];
export const gamesFor = (level: Level, kind: string) =>
  level !== 'KINDER' || playable.includes(kind);
export const allowedIn = (level: Level, type: ItemType) =>
  level !== 'KINDER' || forChildren.includes(type);
