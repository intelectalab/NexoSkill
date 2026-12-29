import type { Conditions, Draft, DraftItem, LearnCourse, Lock } from './api';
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

  const groups = new Map((course.groups ?? []).map((g) => [g.id, g.name]));
  /** Lo que le falta a quien todavía no hizo nada ni es de ninguna sección. */
  const lacks = (set: Conditions | null | undefined): Lock | null => {
    const counted = (set?.list ?? []).filter((c) => !c.item || all.some((i) => i.id === c.item));
    const missing = counted
      .filter((c) => c.kind !== 'FROM' || Date.parse(c.at ?? '') > now.getTime())
      .map((c) => ({
        kind: c.kind,
        item: all.find((i) => i.id === c.item)?.title ?? null,
        min: c.min ?? null,
        max: c.max ?? null,
        at: c.at ?? null,
        group: groups.get(c.group ?? '') ?? null,
      }));
    const any = set?.join === 'ANY';
    return missing.length === 0 || (any && missing.length < counted.length)
      ? null
      : { reason: 'CONDITIONS', any: any && missing.length > 1, missing };
  };

  const lockOf = (
    item: DraftItem,
    opens: string | null,
    whole: Conditions | null | undefined,
  ): Lock | null => {
    if (shut) return shut;
    const at = [opens, item.rule.opens_at]
      .filter((x) => x !== null)
      .sort((a, b) => Date.parse(b) - Date.parse(a))[0];
    if (at !== undefined && Date.parse(at) > now.getTime()) return { reason: 'OPENS', at };
    const unmet = lacks(whole) ?? lacks(item.rule.conditions);
    if (unmet) return unmet;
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
        const lock = lockOf(i, s.opens_at ?? null, s.conditions);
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
