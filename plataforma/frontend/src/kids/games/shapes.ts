/** Las figuras y los colores de los juegos, con el nombre que se les dice a los niños. */
export const shapes = {
  circle: { name: 'círculo', path: 'M50 10A40 40 0 1 1 50 90A40 40 0 1 1 50 10Z' },
  square: {
    name: 'cuadrado',
    path: 'M20 13H80Q87 13 87 20V80Q87 87 80 87H20Q13 87 13 80V20Q13 13 20 13Z',
  },
  triangle: { name: 'triángulo', path: 'M50 11L92 86H8Z' },
  star: {
    name: 'estrella',
    path: 'M50 6L63 36L95 39L71 60L78 92L50 75L22 92L29 60L5 39L37 36Z',
  },
  heart: {
    name: 'corazón',
    path: 'M50 88C10 60 6 40 14 26C24 10 44 14 50 32C56 14 76 10 86 26C94 40 90 60 50 88Z',
  },
} as const;
export type Shape = keyof typeof shapes;

export const colors = {
  red: { name: 'rojo', fill: 'fill-kid-red', back: 'bg-kid-red' },
  blue: { name: 'azul', fill: 'fill-kid-pen', back: 'bg-kid-pen' },
  yellow: { name: 'amarillo', fill: 'fill-kid-yellow', back: 'bg-kid-yellow' },
  green: { name: 'verde', fill: 'fill-kid-good', back: 'bg-kid-good' },
  violet: { name: 'morado', fill: 'fill-kid-for', back: 'bg-kid-for' },
  orange: { name: 'naranja', fill: 'fill-kid-orange', back: 'bg-kid-orange' },
} as const;
export type Color = keyof typeof colors;
