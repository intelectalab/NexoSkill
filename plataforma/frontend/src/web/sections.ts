import type { Item, Kind, Page, Section, Stock } from './api';
import { texts } from './texts';

export const KINDS = Object.keys(texts.kinds) as Kind[];
/** Las que se llenan con una lista. */
export const LISTED: Kind[] = ['TEACHERS', 'REVIEWS', 'FAQ', 'GALLERY'];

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
};

export const newSection = (kind: Kind, id: string): Section => ({
  id,
  kind,
  on: true,
  menu: kind === 'COURSES' || kind === 'CONTACT',
  all: true,
  title: usual[kind] ?? null,
  text: null,
  image: null,
  button: null,
  to: 'CONTACT',
  items: [],
});

/** Si tiene algo que mostrar. La misma regla la aplica el servidor al entregar la página. */
export function hasContent(section: Section, page: Page, stock: Stock): boolean {
  switch (section.kind) {
    case 'HERO':
      return true;
    case 'COURSES':
      return stock.sells;
    case 'CAMPUSES':
      return stock.campuses.length > 0;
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

/** Cómo se llama en la lista: varias de texto libre se distinguen por su título. */
export const nameOf = (section: Section) =>
  section.kind === 'TEXT' && section.title ? section.title : texts.kinds[section.kind][0];
