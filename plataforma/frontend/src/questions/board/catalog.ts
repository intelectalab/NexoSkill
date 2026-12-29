import type { Level } from '../../theme/palette';

/**
 * Los dibujos, fondos y colores del editor visual. Son propios de NexoSkill: no necesitan licencia ni autor.
 * La pregunta guarda solo el nombre del archivo; si uno se cambia, se cambia en todas las láminas.
 */
const files = (found: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(found).map(([path, url]) => [/([a-z-]+)\.svg$/.exec(path)?.[1] ?? path, url]),
  );
const drawingFiles = files(
  import.meta.glob<string>('./drawings/*.svg', { eager: true, query: '?url', import: 'default' }),
);
const sceneFiles = files(
  import.meta.glob<string>('./backgrounds/*.svg', {
    eager: true,
    query: '?url',
    import: 'default',
  }),
);

export interface DrawingGroup {
  name: string;
  /** A qué edades se ofrece primero. Sin escribirlo, a todas. */
  levels?: Level[];
  drawings: Record<string, string>;
}

export const drawingGroups: DrawingGroup[] = [
  {
    name: 'Animales',
    levels: ['KINDER', 'PRIMARY'],
    drawings: {
      dog: 'Perro',
      cat: 'Gato',
      rabbit: 'Conejo',
      bear: 'Oso',
      cow: 'Vaca',
      pig: 'Chancho',
      llama: 'Llama',
      frog: 'Rana',
      chick: 'Pollito',
      bird: 'Pájaro',
      fish: 'Pez',
      butterfly: 'Mariposa',
      turtle: 'Tortuga',
      bee: 'Abeja',
      snail: 'Caracol',
    },
  },
  {
    name: 'Comida',
    levels: ['KINDER', 'PRIMARY'],
    drawings: {
      apple: 'Manzana',
      banana: 'Plátano',
      grapes: 'Uvas',
      strawberry: 'Fresa',
      orange: 'Naranja',
      carrot: 'Zanahoria',
      corn: 'Choclo',
      bread: 'Pan',
      egg: 'Huevo',
      milk: 'Leche',
    },
  },
  {
    name: 'Cosas',
    drawings: {
      ball: 'Pelota',
      balloon: 'Globo',
      car: 'Carro',
      bus: 'Bus',
      pencil: 'Lápiz',
      book: 'Libro',
      backpack: 'Mochila',
      basket: 'Canasta',
      box: 'Caja',
      gift: 'Regalo',
      clock: 'Reloj',
      hat: 'Sombrero',
      umbrella: 'Paraguas',
      key: 'Llave',
    },
  },
  {
    name: 'Naturaleza y lugares',
    levels: ['KINDER', 'PRIMARY', 'SCHOOL'],
    drawings: {
      tree: 'Árbol',
      flower: 'Flor',
      leaf: 'Hoja',
      sun: 'Sol',
      moon: 'Luna',
      star: 'Estrella',
      cloud: 'Nube',
      rain: 'Lluvia',
      rainbow: 'Arcoíris',
      mountain: 'Montaña',
      pond: 'Laguna',
      nest: 'Nido',
      house: 'Casa',
      school: 'Colegio',
      barn: 'Granja',
    },
  },
  {
    name: 'Formas',
    drawings: {
      circle: 'Círculo',
      square: 'Cuadrado',
      triangle: 'Triángulo',
      rectangle: 'Rectángulo',
      rhombus: 'Rombo',
      heart: 'Corazón',
    },
  },
];

/** Los que se ofrecen primero en ese nivel. */
export const drawingsFor = (level: Level): DrawingGroup[] =>
  drawingGroups.filter((g) => !g.levels || g.levels.includes(level));

/** Los demás: no se quitan, van después. */
export const drawingsBeyond = (level: Level): DrawingGroup[] =>
  drawingGroups.filter((g) => g.levels && !g.levels.includes(level));

/** El nombre de cada dibujo. */
export const drawingNames: Record<string, string> = Object.assign(
  {},
  ...drawingGroups.map((g) => g.drawings),
);

export const drawing = (code: string): { url: string | undefined; name: string } => ({
  url: drawingFiles[code],
  name: drawingNames[code] ?? code,
});

/** Un fondo es una escena o un color liso. */
export const backgrounds: Record<
  string,
  { name: string; color: string; url?: string | undefined }
> = {
  meadow: { name: 'Campo', color: '#bfe8fb', url: sceneFiles.meadow },
  andes: { name: 'Sierra', color: '#cfeefb', url: sceneFiles.andes },
  sea: { name: 'Mar', color: '#5cc0ea', url: sceneFiles.sea },
  night: { name: 'Noche', color: '#27306b', url: sceneFiles.night },
  classroom: { name: 'Aula', color: '#ffedc4', url: sceneFiles.classroom },
  room: { name: 'Cuarto', color: '#fde2ec', url: sceneFiles.room },
  white: { name: 'Blanco', color: '#ffffff' },
  sky: { name: 'Celeste', color: '#d3f0fd' },
  lemon: { name: 'Amarillo', color: '#fff3bf' },
  mint: { name: 'Verde', color: '#d5f5e0' },
  rose: { name: 'Rosado', color: '#ffdfe9' },
  lilac: { name: 'Lila', color: '#eadffb' },
};

/** La letra: todos se leen sobre su tarjeta blanca, y el blanco, sobre una oscura. */
export const inks: Record<string, { name: string; color: string }> = {
  ink: { name: 'Oscuro', color: '#2b0f2b' },
  red: { name: 'Rojo', color: '#b91c3c' },
  blue: { name: 'Azul', color: '#1864ab' },
  green: { name: 'Verde', color: '#1f7a3a' },
  orange: { name: 'Naranja', color: '#a14a00' },
  purple: { name: 'Morado', color: '#6741d9' },
  white: { name: 'Blanco', color: '#ffffff' },
};

/** Un color de los de siempre, por su nombre, o cualquiera que se elija. */
export const colorOf = (code: string | undefined): string =>
  code?.startsWith('#') ? code : (inks[code ?? 'ink'] ?? inks.ink)?.color || '#2b0f2b';

/** Formas para armar una lámina. `tall`: su alto por cada parte de su ancho, al agregarla. */
export const shapes: Record<string, { name: string; tall: number; draw: string }> = {
  rect: { name: 'Rectángulo', tall: 0.6, draw: 'M0 0H100V100H0z' },
  round: { name: 'Rectángulo redondeado', tall: 0.6, draw: '' },
  frame: { name: 'Marco', tall: 0.6, draw: '' },
  circle: { name: 'Círculo', tall: 1, draw: '' },
  ring: { name: 'Aro', tall: 1, draw: '' },
  triangle: { name: 'Triángulo', tall: 0.9, draw: 'M50 0L100 100H0z' },
  corner: { name: 'Esquina', tall: 1, draw: 'M0 0H100L0 100z' },
  line: { name: 'Línea', tall: 0.02, draw: 'M0 0H100V100H0z' },
  star: {
    name: 'Estrella',
    tall: 1,
    draw: 'M50 2L61.8 36.8 98.5 37.2 69 59.1 80 94 50 73 20 94 31 59.1 1.5 37.2 38.2 36.8z',
  },
  heart: {
    name: 'Corazón',
    tall: 0.95,
    draw: 'M50 96C18 70 2 52 2 30 2 13 14 4 27 4c10 0 18 6 23 15C55 10 63 4 73 4c13 0 25 9 25 26 0 22-16 40-48 66z',
  },
  arrow: { name: 'Flecha', tall: 0.5, draw: 'M0 32H62V4L100 50 62 96V68H0z' },
  bubble: {
    name: 'Globo de diálogo',
    tall: 0.75,
    draw: 'M12 0H88Q100 0 100 14V62Q100 76 88 76H46L24 100V76H12Q0 76 0 62V14Q0 0 12 0z',
  },
};
