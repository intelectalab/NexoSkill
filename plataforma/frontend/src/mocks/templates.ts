import type { Area, AreaLevel, Managed, MockDraft, Topic } from './api';
import { texts } from './texts';

export type Template = keyof typeof texts.templates;

const levels: Record<AreaLevel, number[]> = {
  ANY: [1, 2, 3, 4, 5],
  BASIC: [1, 2],
  MIDDLE: [2, 3],
  HIGH: [4, 5],
};

export const available = (topics: Topic[], area: Area) =>
  topics
    .filter((t) => area.topics.includes(t.id))
    .flatMap((t) => levels[area.level].map((l) => t.counts[l as 1] ?? 0))
    .reduce((a, b) => a + b, 0);

export const blankArea = (over: Partial<Area> = {}): Area => ({
  name: texts.form.newArea,
  topics: [],
  level: 'ANY',
  count: 5,
  points: 1,
  questions: [],
  ...over,
});

/** Un simulacro listo para revisar: un área por cada unidad del banco, las que tienen más preguntas. */
export function draftFrom(template: Template, { topics }: Managed, courseId: string): MockDraft {
  const units = new Map<string, Topic[]>();
  for (const t of topics) units.set(t.unit, [...(units.get(t.unit) ?? []), t]);
  const areas = (most: number, count: number) => {
    const list = [...units]
      .map(([name, all]) => ({
        // Primero lo del curso; después, el banco general
        own: all.some((t) => t.course_id !== null),
        area: blankArea({ name: name.slice(0, 40), topics: all.map((t) => t.id) }),
      }))
      .map(({ own, area }) => ({
        own,
        area: { ...area, count: Math.min(count, available(topics, area)) },
      }))
      .sort((a, b) => Number(b.own) - Number(a.own) || b.area.count - a.area.count)
      .slice(0, most)
      .map(({ area }) => area);
    return list.length > 0 ? list : [blankArea({ count })];
  };
  const base: MockDraft = {
    title: texts.names[template],
    instructions: '',
    course_id: courseId,
    penalty: 0,
    pass: null,
    minutes: 60,
    attempts: 1,
    opens_at: null,
    closes_at: null,
    answers: 'END',
    show_rank: true,
    areas: [blankArea({ count: 10 })],
  };
  switch (template) {
    case 'ADMISSION': {
      const opens = new Date();
      opens.setDate(opens.getDate() + 3);
      opens.setHours(9, 0, 0, 0);
      const closes = new Date(opens);
      closes.setHours(12);
      return {
        ...base,
        penalty: 0.25,
        opens_at: opens.toISOString(),
        closes_at: closes.toISOString(),
        answers: 'CLOSE',
        areas: areas(4, 5),
      };
    }
    case 'QUICK':
      return { ...base, minutes: 15, attempts: null, show_rank: false, areas: areas(2, 5) };
    case 'AREA':
      return { ...base, minutes: 40, attempts: 2, areas: areas(1, 15) };
    case 'CERTIFICATE': {
      const chosen = areas(2, 10);
      const max = chosen.reduce((sum, a) => sum + Number(a.count) * Number(a.points), 0);
      return {
        ...base,
        attempts: 2,
        show_rank: false,
        pass: Math.max(1, Math.ceil(max * 0.7)),
        areas: chosen,
      };
    }
    case 'BLANK':
      return base;
  }
}
