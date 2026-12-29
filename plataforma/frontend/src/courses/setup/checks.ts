import { type CourseOffer, money } from '../../sales/api';
import { texts as moduleTexts } from '../../sales/moduleTexts';
import type { Draft } from '../api';
import { texts as common } from '../texts';
import { texts } from './texts';

const t = texts.publish;

/** Lo que está y lo que falta. Nada de esto impide publicar, salvo lo que diga el servidor. */
export function checks(course: Draft, offer: CourseOffer | null): [ready: boolean, text: string][] {
  const about: [boolean, string][] =
    course.cover && course.summary
      ? [[true, t.about]]
      : [
          ...(course.cover ? [] : [[false, t.noImage] as [boolean, string]]),
          ...(course.summary ? [] : [[false, t.noSummary] as [boolean, string]]),
        ];
  const { starts_on = null, ends_on = null, access_days = null } = course;
  const dates: [boolean, string] = starts_on
    ? [true, `${t.dates}: ${texts.between(starts_on, ends_on)}`]
    : access_days !== null
      ? [true, `${t.dates}: ${texts.daysEach(access_days)}`]
      : course.mode === 'SELF' || course.mode === 'MOCKS'
        ? [true, course.mode === 'SELF' ? common.card.self : common.card.mocks]
        : [false, t.noStart];
  const sale: [boolean, string][] =
    offer === null
      ? []
      : !offer.listed
        ? [[true, t.noSale]]
        : offer.price === null
          ? [[false, t.noPrice]]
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
                  .map((m): [boolean, string] => [false, t.unopened(m.title)]),
              ]
            : [[true, t.price(money(offer.price))]];
  return [
    ...about,
    dates,
    ...sale,
    ...(course.mode === 'MOCKS'
      ? [[true, t.noMocks] as [boolean, string]]
      : course.sections
          .filter((s) => s.items.length === 0)
          .map((s): [boolean, string] => [false, t.emptyModule(s.title)])),
    ...((course.teachers ?? []).length === 0 ? [[false, t.noTeacher] as [boolean, string]] : []),
  ];
}
