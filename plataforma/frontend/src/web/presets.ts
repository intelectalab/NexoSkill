import type { Kind, Page, Section, Stock } from './api';
import { freeId, newSection } from './sections';

type Shape = Partial<Pick<Section, 'look' | 'tone' | 'size' | 'align' | 'title' | 'menu'>>;
export interface Preset {
  id: string;
  /** Para qué tipos de institución va primero. */
  levels: string[];
  parts: [Kind, Shape][];
}

/** Páginas completas para empezar. Dicen qué secciones van, en qué orden y con qué forma: nada de lo que la institución escribe. */
export const PRESETS: Preset[] = [
  {
    id: 'kids',
    levels: ['KINDER'],
    parts: [
      ['HERO', { look: 'CENTER', size: 'L' }],
      ['GALLERY', { look: 'MOSAIC', title: 'Así jugamos y aprendemos' }],
      ['WHY', { look: 'CARDS', tone: 'TINT', align: 'CENTER' }],
      ['TEACHERS', { look: 'ROUND', align: 'CENTER', title: 'Quiénes los cuidan' }],
      ['REVIEWS', { look: 'STRIP', title: 'Lo que dicen las familias' }],
      ['MAP', { look: 'SIDE' }],
      ['CONTACT', { look: 'CARDS', tone: 'BRAND' }],
    ],
  },
  {
    id: 'school',
    levels: ['PRIMARY', 'SCHOOL'],
    parts: [
      ['HERO', { look: 'SLIDES', size: 'L' }],
      ['WHY', { look: 'CHECKS' }],
      ['STATS', { look: 'ROW', tone: 'BRAND', align: 'CENTER' }],
      ['TEACHERS', { look: 'CARDS' }],
      ['GALLERY', { look: 'GRID' }],
      ['EVENTS', { look: 'LINE' }],
      ['CAMPUSES', { look: 'CARDS' }],
      ['CONTACT', { look: 'LIST' }],
    ],
  },
  {
    id: 'academy',
    levels: ['ACADEMY', 'CENTER'],
    parts: [
      ['HERO', { look: 'SIDE' }],
      ['COURSES', { look: 'STRIP' }],
      ['STATS', { look: 'CARDS', tone: 'TINT' }],
      ['REVIEWS', { look: 'CARDS' }],
      ['PLANS', { look: 'GRID' }],
      ['TEACHERS', { look: 'ROUND', align: 'CENTER' }],
      ['FAQ', { look: 'FOLD' }],
      ['ASK', { look: 'BOX', tone: 'BRAND' }],
    ],
  },
  {
    id: 'institute',
    levels: ['HIGHER'],
    parts: [
      ['HERO', { look: 'PHOTO', size: 'L' }],
      ['WHY', { look: 'TEXT' }],
      ['COURSES', { look: 'LIST' }],
      ['TEACHERS', { look: 'ROW' }],
      ['LOGOS', { look: 'ROW', align: 'CENTER' }],
      ['EVENTS', { look: 'LIST' }],
      ['FAQ', { look: 'OPEN' }],
      ['CONTACT', { look: 'CARDS', tone: 'DARK' }],
    ],
  },
  {
    id: 'company',
    levels: ['COMPANY'],
    parts: [
      ['HERO', { look: 'SIDE', size: 'L' }],
      ['LOGOS', { look: 'STRIP', size: 'S' }],
      ['STATS', { look: 'LINES' }],
      ['WHY', { look: 'CARDS' }],
      ['COURSES', { look: 'GRID' }],
      ['REVIEWS', { look: 'QUOTE', tone: 'TINT', align: 'CENTER' }],
      ['ASK', { look: 'BOX', tone: 'DARK' }],
    ],
  },
  {
    id: 'center',
    levels: ['CENTER', 'COMPANY'],
    parts: [
      ['HERO', { look: 'CENTER', tone: 'BRAND' }],
      ['EVENTS', { look: 'CARDS', title: 'Próximos inicios' }],
      ['COURSES', { look: 'GRID' }],
      ['VIDEO', { look: 'RIGHT' }],
      ['FAQ', { look: 'CARDS' }],
      ['ASK', { look: 'PLAIN', tone: 'TINT' }],
      ['MAP', { look: 'WIDE' }],
    ],
  },
  {
    id: 'story',
    levels: ['KINDER', 'PRIMARY', 'SCHOOL', 'ACADEMY'],
    parts: [
      ['HERO', { look: 'SLIDES', size: 'L' }],
      ['TEXT', { look: 'LEFT', title: 'Nuestra historia' }],
      ['GALLERY', { look: 'STRIP' }],
      ['REVIEWS', { look: 'QUOTE', align: 'CENTER' }],
      ['TEACHERS', { look: 'CARDS' }],
      ['CONTACT', { look: 'LIST', tone: 'TINT' }],
    ],
  },
  {
    id: 'short',
    levels: ['HIGHER', 'ACADEMY', 'CENTER', 'COMPANY'],
    parts: [
      ['HERO', { look: 'CENTER', size: 'L' }],
      ['COURSES', { look: 'STRIP' }],
      ['CONTACT', { look: 'CARDS', align: 'CENTER' }],
    ],
  },
];

/** Primero los de su tipo de institución. */
export const presetsFor = (level: string) =>
  [...PRESETS].sort((a, b) => Number(b.levels.includes(level)) - Number(a.levels.includes(level)));

/**
 * Las secciones con ese diseño. Lo que ya estaba escrito se queda en su sección y toma la forma nueva; lo que el diseño no
 * nombra va al final si tiene algo, para que nada se pierda.
 */
export function withPreset(page: Page, preset: Preset, stock: Pick<Stock, 'sells'>): Section[] {
  const left = [...page.sections];
  const out: Section[] = [];
  for (const [kind, { title, ...shape }] of preset.parts) {
    if (!stock.sells && ['COURSES', 'PLANS', 'ASK'].includes(kind)) continue;
    const at = left.findIndex((s) => s.kind === kind);
    const [mine] = at === -1 ? [] : left.splice(at, 1);
    const fresh = newSection(kind, freeId(kind, [...page.sections, ...out]));
    out.push(
      mine
        ? { ...mine, tone: 'AUTO', size: 'M', align: 'LEFT', ...shape, on: true }
        : { ...fresh, ...shape, ...(title !== undefined && { title }) },
    );
  }
  const wrote = (s: Section) => Boolean(s.text ?? s.image ?? s.link) || s.items.length > 0;
  return [...out, ...left.map((s) => (wrote(s) ? s : { ...s, on: false }))].slice(0, 20);
}
