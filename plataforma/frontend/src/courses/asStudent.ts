import type { Draft, DraftItem, LearnCourse, Lock } from './api';
import { dayOf } from '../dates';

/** El borrador como lo encontraría quien recién empieza. Las reglas son las de LearnerCourse, en el servidor. */
export function asStudent(course: Draft, now = new Date()): LearnCourse {
  const sections = course.sections
    .filter((s) => !s.hidden)
    .map((s) => ({ ...s, items: s.items.filter((i) => i.rule.visible) }))
    .filter((s) => s.items.length > 0);
  const all = sections.flatMap((s) => s.items);
  const starts = course.starts_on ?? null;
  const shut: Lock | null =
    starts !== null && starts > dayOf(now) ? { reason: 'STARTS', at: starts } : null;

  const lockOf = (item: DraftItem, opens: string | null): Lock | null => {
    if (shut) return shut;
    const at = [opens, item.rule.opens_at]
      .filter((x) => x !== null)
      .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
    if (at !== undefined && Date.parse(at) > now.getTime()) return { reason: 'OPENS', at };
    const before = course.sequential
      ? all.slice(0, all.indexOf(item)).findLast((i) => i.rule.required)
      : undefined;
    const waits = all.find((i) => i.id === item.rule.after) ?? (item.rule.after ? null : before);
    if (waits) return { reason: 'AFTER', item: waits.title };
    const closes = item.rule.closes_at;
    return closes !== null && Date.parse(closes) <= now.getTime()
      ? { reason: 'CLOSED', at: closes }
      : null;
  };

  return {
    id: course.id,
    title: course.title,
    summary: course.summary,
    level: course.level,
    progress: 0,
    starts_on: starts,
    ends_on: course.ends_on ?? null,
    shut,
    mode: course.mode ?? 'GUIDED',
    sections: sections.map((s) => ({
      id: s.id,
      title: s.title,
      items: s.items.map((i) => {
        const lock = lockOf(i, s.opens_at ?? null);
        return {
          id: i.id,
          type: i.type,
          title: i.title,
          required: i.rule.required,
          completion: i.rule.completion,
          done: false,
          lock,
          text: i.type === 'LABEL' && lock === null ? i.text : null,
        };
      }),
    })),
  };
}
