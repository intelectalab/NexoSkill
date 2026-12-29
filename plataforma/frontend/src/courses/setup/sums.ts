import { type CourseOffer, money } from '../../sales/api';
import type { Draft } from '../api';
import { checks } from './checks';
import { texts } from './texts';
import type { Values } from './values';

const t = texts.sums;

interface Now {
  course: Draft;
  v: Values;
  offer: CourseOffer | null;
  /** Lleva pesos y certificado. */
  weighs: boolean;
  certificates: boolean;
}

const join = (parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' · ');
const sold = (offer: CourseOffer | null) => offer !== null && offer.listed && offer.price !== null;

/** Lo que cada parte tiene puesto, sin abrirla. */
export const sumOf: Record<keyof typeof texts.names, (now: Now) => string> = {
  basic: ({ course, v }) =>
    join([
      v.category || texts.basic.noCategory,
      v.difficulty && texts.basic.difficulties[v.difficulty],
      !course.cover && t.noImage,
    ]),
  study: ({ course, v }) =>
    join([
      texts.study.modes[v.mode][0],
      v.mode !== 'MOCKS' && t.modules(course.sections.length),
      (course.teachers ?? []).map((p) => `${p.first_name} ${p.last_name}`.trim()).join(', '),
    ]),
  dates: ({ v }) =>
    v.starts_on
      ? texts.between(v.starts_on, v.ends_on || null)
      : v.access_days
        ? texts.daysEach(Number(v.access_days))
        : v.ends_on
          ? t.until(v.ends_on)
          : t.noDates,
  sale: ({ v, offer }) =>
    sold(offer) ? money(offer?.price ?? '0') : v.self_enroll ? t.free : t.noSale,
  entry: ({ v, offer }) =>
    join([
      sold(offer) && t.buys,
      t.list,
      !sold(offer) && v.self_enroll && t.open,
      v.enroll_key && t.key,
      v.seats && t.seats(v.seats),
    ]),
  grades: ({ weighs, certificates }) => join([weighs && t.weights, certificates && t.certificate]),
  publish: ({ course, offer }) => {
    if (course.archived) return t.archived;
    if (course.version !== null) return course.has_changes ? t.changes : t.published;
    const missing = checks(course, offer).filter(([ready]) => !ready).length;
    return join([t.draft, missing > 0 && t.missing(missing)]);
  },
};
