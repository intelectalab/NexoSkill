import type { Item, Kind, Page, Section, Shown, Stock } from './api';
import { texts } from './texts';

export const KINDS = Object.keys(texts.kinds) as Kind[];
/** Las que se llenan con una lista. */
export const LISTED: Kind[] = ['TEACHERS', 'REVIEWS', 'FAQ', 'GALLERY', 'STATS', 'LOGOS', 'EVENTS'];
/** Con una lista solo en alguna de sus formas. */
export const listed = (s: Section) =>
  LISTED.includes(s.kind) ||
  (s.kind === 'WHY' && s.look !== 'TEXT') ||
  (s.kind === 'HERO' && s.look === 'SLIDES');
/** De estas, una sola en la página. */
export const ONCE: Kind[] = ['HERO', 'COURSES', 'PLANS', 'CAMPUSES', 'MAP', 'CONTACT', 'ASK'];

/** Las formas de cada sección. La primera es la de siempre. */
export const LOOKS: Record<Kind, string[]> = {
  HERO: ['PHOTO', 'SIDE', 'CENTER', 'SLIDES'],
  COURSES: ['GRID', 'STRIP', 'LIST'],
  WHY: ['TEXT', 'CARDS', 'CHECKS'],
  TEACHERS: ['ROW', 'CARDS', 'ROUND'],
  REVIEWS: ['CARDS', 'QUOTE', 'STRIP'],
  FAQ: ['FOLD', 'OPEN', 'CARDS'],
  GALLERY: ['GRID', 'MOSAIC', 'STRIP'],
  TEXT: ['RIGHT', 'LEFT', 'TOP'],
  STATS: ['ROW', 'CARDS', 'LINES'],
  LOGOS: ['ROW', 'CARDS', 'STRIP'],
  EVENTS: ['LIST', 'CARDS', 'LINE'],
  VIDEO: ['WIDE', 'RIGHT', 'LEFT'],
  CONTACT: ['LIST', 'CARDS'],
  CAMPUSES: ['GRID', 'CARDS'],
  PLANS: ['GRID', 'STRIP'],
  MAP: ['WIDE', 'SIDE'],
  ASK: ['PLAIN', 'BOX'],
};

export const blankItem: Item = {
  title: null,
  detail: null,
  text: null,
  image: null,
  allowed: false,
};

const usual: Partial<Record<Kind, string>> = {
  COURSES: 'Nuestros cursos',
  WHY: 'Por qué estudiar aquí',
  TEACHERS: 'Nuestros docentes',
  REVIEWS: 'Lo que dicen',
  FAQ: 'Preguntas frecuentes',
  GALLERY: 'Así son nuestras clases',
  CAMPUSES: 'Dónde estamos',
  CONTACT: 'Contacto',
  PLANS: 'Planes y precios',
  STATS: 'En cifras',
  LOGOS: 'Confían en nosotros',
  EVENTS: 'Próximas fechas',
  MAP: 'Cómo llegar',
  ASK: 'Pide información',
};

/** Lo que mostraba la tarjeta de un curso antes de poder elegirlo. La misma lista está en WebBody. */
export const SHOWN: Shown[] = [
  'IMAGE',
  'CATEGORY',
  'LEVEL',
  'MODULES',
  'HOURS',
  'MODE',
  'START',
  'GOALS',
  'SUMMARY',
  'CONTENT',
  'FREE',
  'PRICE',
  'SEATS',
];

export const newSection = (kind: Kind, id: string): Section => ({
  id,
  kind,
  on: true,
  menu: kind === 'COURSES' || kind === 'CONTACT',
  all: true,
  show: kind === 'COURSES' ? SHOWN : [],
  title: usual[kind] ?? null,
  text: null,
  image: null,
  button: null,
  to: 'CONTACT',
  items: [],
  look: LOOKS[kind][0] ?? '',
  tone: 'AUTO',
  size: 'M',
  align: 'LEFT',
  link: null,
});

/** Un nombre que no se repite en la página: «text», «text-2»… */
export function freeId(kind: Kind, sections: Section[]): string {
  const taken = sections.map((s) => s.id);
  const base = kind.toLowerCase();
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${String(n)}`;
  return id;
}

/** Si tiene algo que mostrar. La misma regla la aplica el servidor al entregar la página. */
export function hasContent(section: Section, page: Page, stock: Stock): boolean {
  switch (section.kind) {
    case 'HERO':
      return true;
    case 'COURSES':
      return stock.sells;
    case 'CAMPUSES':
      return stock.campuses.length > 0;
    case 'PLANS':
      return stock.sells && stock.plans.length > 0;
    case 'ASK':
      return stock.sells;
    case 'VIDEO':
      return section.link !== null && section.link !== '';
    case 'MAP':
      return Boolean(page.address);
    case 'CONTACT':
      return Boolean(
        stock.sells || section.text || page.phone || page.email || page.address || page.whatsapp,
      );
    default:
      return Boolean(section.text || section.image || section.items.length > 0);
  }
}

/** Cómo se llama en el menú: corto, no con su título. */
export const menuName = (section: Section) =>
  section.kind === 'COURSES' ? 'Cursos' : nameOf(section);

/** Cómo se llama en la lista: las que pueden repetirse se distinguen por su título. */
export const nameOf = (section: Section) =>
  section.title && (section.kind === 'TEXT' || section.id !== section.kind.toLowerCase())
    ? ONCE.includes(section.kind)
      ? texts.kinds[section.kind][0]
      : section.title
    : texts.kinds[section.kind][0];
