import type { Page, Popup } from './api';

/** Dónde está quien mira. «OTHER»: ahí salen solo los que van en todas las pantallas. */
export interface Place {
  page: Page | 'OTHER';
  course: string | null;
}

const COURSE_TABS_WITH_WORK = ['practicar', 'simulacros'];
const uuid = /^[0-9a-f-]{36}$/;

/**
 * La pantalla de una dirección, para quien ingresó. Null: ahí nunca sale un aviso. Son las pantallas donde se está haciendo
 * algo que no se interrumpe: una actividad, un examen, una práctica, una partida, un pago o un juego de los niños.
 */
export function placeOf(
  path: string,
  { kinder, isTab }: { kinder: boolean; isTab: (address: string | undefined) => boolean },
): Place | null {
  const [, first = '', second, third, ...rest] = path.split('/');
  const at = (page: Place['page']): Place => ({ page, course: null });
  switch (first) {
    case '':
      return at('HOME');
    case 'cursos':
      if (second === undefined) return at('COURSES');
      if (!uuid.test(second)) return third === undefined && second === 'rutas' ? at('OTHER') : null;
      if (third !== undefined && !isTab(third)) return null;
      return COURSE_TABS_WITH_WORK.includes(third ?? '') && rest.length > 0
        ? null
        : { page: 'COURSE', course: second };
    case 'catalogo':
      if (second === undefined || second === 'area') return at('CATALOG');
      return second === 'compras' ? at('OTHER') : null;
    case 'mi-ruta':
    case 'pagos':
    case 'por-calificar':
      return second === undefined ? at('OTHER') : null;
    case 'tareas':
      // «Jugar en casa»: el que mira es el niño
      return kinder ? null : at('OTHER');
    case 'aulas':
    case 'avisos-emergentes':
    case 'pregunta-para-moodle':
      return null;
    default:
      return at('OTHER');
  }
}

/** ¿Este aviso va en esta pantalla? */
export const goesHere = (popup: Popup, { page, course }: Place, now = Date.now()) =>
  (popup.until === null || new Date(popup.until.replace(' ', 'T')).getTime() > now) &&
  (popup.course_id
    ? page === 'COURSE' && popup.course_id === course
    : popup.pages.length === 0 || (page !== 'OTHER' && popup.pages.includes(page)));
