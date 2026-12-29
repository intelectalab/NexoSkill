import { draw, type Draft, newKey, type Piece, shape, write } from '../questions/board/draft';
import type { Template } from '../questions/board/lookOnly';
import type { FieldValue } from '../questions/board/Stage';
import { day } from '../dates';
import type { PaperText } from './Paper';
import { texts } from './texts';

const t = texts.page;
const names = texts.admin.free.fields;

/** Lo que dice cada dato en este certificado. */
export const valuesOf = (c: PaperText, logo: string | null): Record<string, FieldValue> => ({
  title: { name: names.title, text: c.heading ?? t.title },
  grants: { name: names.grants, text: t.grants(c.institution) },
  student: { name: names.student, text: c.student },
  body: { name: names.body, text: c.body ?? t.finished },
  course: { name: names.course, text: c.title },
  facts: {
    name: names.facts,
    text: [
      c.hours !== null && t.hours(c.hours),
      day(c.issued_at),
      c.grade !== null && t.grade(c.grade),
      c.expires_at && t.until(c.expires_at),
    ]
      .filter(Boolean)
      .join(' · '),
  },
  signer: { name: names.signer, text: c.signer?.name ?? null },
  role: { name: names.role, text: c.signer?.role ?? null },
  logo: { name: names.logo, image: logo },
  qr: { name: names.qr, image: c.qr },
  code: { name: names.code, text: c.code },
});

type Written = Partial<Pick<Piece, 'font' | 'bold' | 'align' | 'width' | 'color'>>;
const field = (code: string, x: number, y: number, size: number, more: Written = {}): Piece => ({
  ...write('', x, y, size, { font: 'serif', bold: false, width: 80, ...more }),
  type: 'field',
  field: code,
  text: undefined,
});
const image = (code: 'logo' | 'qr', x: number, y: number, size: number): Piece => ({
  key: newKey(),
  type: 'field',
  field: code,
  x,
  y,
  size,
  turn: 0,
  role: 'decor',
  to: null,
});
const sheet = (background: string, elements: Piece[]): Draft => ({
  background,
  image: null,
  elements,
});
const SOFT = '#4a5568';

/** Con su color, para empezar ya con algo que se puede entregar. Todas llevan lo que no puede faltar. */
export const paperTemplates = (color: string): Template[] => [
  {
    name: 'Clásico',
    detail: 'Marco fino y dos esquinas de color',
    make: () =>
      sheet('white', [
        { ...shape('corner', 9, 12.7, 18, 1, color) },
        { ...shape('corner', 96, 94.3, 8, 1, color), turn: 180 },
        shape('frame', 50, 50, 97.5, 0.69, color),
        image('logo', 50, 13, 11),
        field('title', 50, 26, 5.2),
        field('grants', 50, 35, 2),
        field('student', 50, 44, 4.6, { color }),
        shape('line', 50, 49.5, 58, 0.004, color),
        field('body', 50, 54.5, 2),
        field('course', 50, 62, 3.2, { bold: true }),
        field('facts', 50, 69, 1.9, { color: SOFT }),
        shape('line', 50, 82, 30, 0.006, SOFT),
        field('signer', 50, 85, 1.9, { width: 40 }),
        field('role', 50, 88.7, 1.7, { width: 40, color: SOFT }),
        image('qr', 87, 78, 11),
        field('code', 87, 89.5, 1.4, { width: 22 }),
      ]),
  },
  {
    name: 'Moderno',
    detail: 'Una franja de color a un lado',
    make: () => {
      const left = { font: 'sans', align: 'left', width: 62 } as const;
      return sheet('white', [
        shape('rect', 11, 50, 22, 3.22, color),
        image('logo', 11, 17, 14),
        image('qr', 11, 76, 13),
        field('code', 11, 89, 1.4, { font: 'sans', width: 20, color: 'white' }),
        field('title', 61, 20, 5, { ...left, bold: true }),
        field('grants', 61, 31, 1.9, { ...left, color: SOFT }),
        field('student', 61, 42, 4.6, { ...left, bold: true, color }),
        field('body', 61, 53, 1.9, { ...left, color: SOFT }),
        field('course', 61, 61, 3, { ...left, bold: true }),
        field('facts', 61, 69, 1.8, { ...left, color: SOFT }),
        field('signer', 61, 85, 1.9, { ...left, bold: true }),
        field('role', 61, 89, 1.7, { ...left, color: SOFT }),
      ]);
    },
  },
  {
    name: 'Diploma',
    detail: 'Doble marco y el nombre a mano',
    make: () =>
      sheet('white', [
        shape('frame', 50, 50, 96, 0.69, color),
        shape('frame', 50, 50, 92.5, 0.685, color),
        image('logo', 50, 14, 10),
        field('title', 50, 27, 6),
        shape('star', 34, 35.5, 2, 1, color),
        shape('line', 50, 35.5, 26, 0.006, color),
        shape('star', 66, 35.5, 2, 1, color),
        field('grants', 50, 41, 1.9),
        field('student', 50, 51, 4.2, { font: 'script', color }),
        field('body', 50, 60, 1.9),
        field('course', 50, 66.5, 3, { bold: true }),
        field('facts', 50, 73, 1.8, { color: SOFT }),
        shape('line', 27, 84, 28, 0.006, SOFT),
        field('signer', 27, 87, 1.8, { width: 34 }),
        field('role', 27, 90.3, 1.5, { width: 34, color: SOFT }),
        image('qr', 84, 81, 10),
        field('code', 84, 91.3, 1.3, { width: 20 }),
      ]),
  },
  {
    name: 'Alegre',
    detail: 'Para los más pequeños, con dibujos',
    make: () =>
      sheet('lemon', [
        shape('round', 50, 50, 90, 0.63, '#ffffff'),
        draw('sun', 10, 14, 13),
        draw('book', 90, 15, 12),
        draw('star', 10, 86, 11),
        image('logo', 50, 15, 10),
        field('title', 50, 28, 6, { font: undefined, bold: true, color }),
        field('grants', 50, 38, 2, { font: undefined }),
        field('student', 50, 48, 5.4, { font: undefined, bold: true }),
        field('body', 50, 57, 2, { font: undefined }),
        field('course', 50, 64, 3.2, { font: undefined, bold: true, color }),
        field('facts', 50, 71, 1.9, { font: undefined }),
        field('signer', 50, 81, 2, { font: undefined, bold: true, width: 40 }),
        field('role', 50, 85, 1.7, { font: undefined, width: 40 }),
        image('qr', 84, 77, 10),
        field('code', 84, 87.5, 1.3, { font: undefined, width: 20 }),
      ]),
  },
];
