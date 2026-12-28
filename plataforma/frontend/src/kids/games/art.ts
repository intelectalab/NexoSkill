/** Los dibujos de los juegos listos y del espacio del niño, todos de una misma mano. */
const files = import.meta.glob<string>('./art/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** El orden es el del álbum: así se ganan las figuritas. El servidor tiene la misma lista. */
export const stickers = {
  cat: 'gato',
  fish: 'pez',
  duck: 'pato',
  bear: 'oso',
  bee: 'abeja',
  llama: 'llama',
  apple: 'manzana',
  grapes: 'uva',
  banana: 'plátano',
  sun: 'sol',
  moon: 'luna',
  star: 'estrella',
  flower: 'flor',
  house: 'casa',
  boat: 'barco',
  tree: 'árbol',
  igloo: 'iglú',
  butterfly: 'mariposa',
  rabbit: 'conejo',
  turtle: 'tortuga',
  snail: 'caracol',
  whale: 'ballena',
  carrot: 'zanahoria',
  umbrella: 'paraguas',
  balloon: 'globo',
} as const;
export type Sticker = keyof typeof stickers;
export const isSticker = (code: string): code is Sticker => code in stickers;

type Scenery =
  'guide-happy' | 'guide-sad' | 'hills' | 'world-shapes' | 'world-think' | 'notices' | 'path';

export const art = (name: Sticker | Scenery): string => files[`./art/${name}.svg`] ?? '';
