import type { CourseOffer, ModuleInput } from './api';

/** «100», «100.5» o «100,50». */
export const isPrice = (text: string) =>
  /^\d{1,8}([.,]\d{1,2})?$/.test(text.trim()) && Number(text.replace(',', '.')) > 0;
export const priceOf = (text: string) => text.trim().replace(',', '.');
/** «150.00» se escribe «150». */
export const short = (amount: string) => amount.replace(/\.00$/, '');

/** Lo que ya está guardado, para volver a enviarlo con un cambio. */
export function inputOf(offer: CourseOffer): ModuleInput | null {
  const terms = offer.modules;
  if (terms === null) return null;
  return {
    initial: terms.initial,
    amounts: terms.parts,
    first_part: terms.first_part,
    first_part_on: terms.first_part_on,
    due_day: terms.due_day,
    every: terms.every ?? 1,
    every_unit: terms.every_unit ?? 'MONTH',
    may_advance: terms.may_advance ?? true,
    due_by: terms.due_by ?? 'DATE',
    samples: terms.modules.filter((m) => m.free).map((m) => m.id),
    full_discount: terms.full_discount,
    sells_to: offer.sells_to,
    in_order: terms.in_order,
    opens_unpaid: terms.opens_unpaid,
    paid_certificate: terms.paid_certificate,
    initial_opens_first: terms.initial_opens_first,
    opens: terms.auto ? null : Object.fromEntries(terms.modules.map((m) => [m.id, m.part])),
    listed: offer.listed,
  };
}
