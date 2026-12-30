import { type CourseOffer, money } from '../../sales/api';
import { texts as moduleTexts } from '../../sales/moduleTexts';
import type { Draft } from '../api';
import { texts as common } from '../texts';
import { texts } from './texts';

const t = texts.missing;
/** «short»: cómo se dice en una lista corta, si falta. */
type Check = [ready: boolean, text: string, short?: string];

/** En una línea, para leerlo sin abrir la lista. Vacío: no falta nada. */
export function lacks(course: Draft, offer: CourseOffer | null): string[] {
  return checks(course, offer).flatMap(([ready, text, short]) => (ready ? [] : [short ?? text]));
}

/** Lo que está y lo que falta. Nada de esto impide mostrar el curso. */
export function checks(course: Draft, offer: CourseOffer | null): Check[] {
  const about: Check[] =
    course.cover && course.summary
      ? [[true, t.about]]
      : [
          ...(course.cover ? [] : [[false, t.noImage, t.short.image] as Check]),
          ...(course.summary ? [] : [[false, t.noSummary, t.short.summary] as Check]),
        ];
  const { starts_on = null, ends_on = null, access_days = null } = course;
  const dates: Check = starts_on
    ? [true, `${t.dates}: ${texts.between(starts_on, ends_on)}`]
    : access_days !== null
      ? [true, `${t.dates}: ${texts.daysEach(access_days)}`]
      : course.mode === 'SELF' || course.mode === 'MOCKS'
        ? [true, course.mode === 'SELF' ? common.card.self : common.card.mocks]
        : [false, t.noStart, t.short.start];
  const sale: Check[] =
    offer === null
      ? []
      : !offer.listed
        ? [[true, t.noSale]]
        : offer.price === null
          ? [[false, t.noPrice, t.short.price]]
          : offer.mode === 'MODULES' && offer.modules
            ? [
                [
                  true,
                  t.price(
                    moduleTexts.about(
                      money(offer.modules.initial),
                      offer.modules.parts.length,
                      money(offer.modules.total),
                    ),
                  ),
                ],
                ...offer.modules.modules
                  .filter((m) => m.part === null)
                  .map((m): Check => [false, t.unopened(m.title), t.short.unopened(m.title)]),
              ]
            : [[true, t.price(money(offer.price))]];
  return [
    ...about,
    dates,
    ...sale,
    ...(course.mode === 'MOCKS'
      ? [[true, t.noMocks] as Check]
      : course.sections
          .filter((s) => s.items.length === 0)
          .map((s): Check => [false, t.emptyModule(s.title), t.short.module(s.title)])),
    ...((course.teachers ?? []).length === 0
      ? [[false, t.noTeacher, t.short.teacher] as Check]
      : []),
  ];
}
