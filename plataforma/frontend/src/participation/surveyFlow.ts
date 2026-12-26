import type { AskedQuestion, Condition, SurveyAnswer, SurveyKind } from './api';

/** De qué número a cuál. */
export const numbers: Partial<Record<SurveyKind, [number, number]>> = {
  SCALE: [1, 5],
  STARS: [1, 5],
  NPS: [0, 10],
};
export const range = ([from, to]: [number, number]) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);
export const withOptions = (kind: SurveyKind) => ['ONE', 'MANY', 'ORDER'].includes(kind);

type Answers = Record<string, SurveyAnswer>;

const holds = ({ op, value }: Condition, answer: SurveyAnswer | undefined) =>
  op === 'MIN'
    ? typeof answer === 'number' && answer >= Number(value)
    : op === 'MAX'
      ? typeof answer === 'number' && answer <= Number(value)
      : Array.isArray(answer)
        ? answer.includes(String(value))
        : answer === value;

/** Las que le tocan según lo que va respondiendo. El servidor aplica la misma regla al recibirlas. */
export function asked(questions: AskedQuestion[], answers: Answers): AskedQuestion[] {
  const shown = new Set<string>();
  return questions.filter((q) => {
    // Si no le tocó la primera, tampoco la que depende de ella
    const fits =
      !q.hidden && (!q.if || (shown.has(q.if.question) && holds(q.if, answers[q.if.question])));
    if (fits) shown.add(q.id);
    return fits;
  });
}

/** Con páginas, van como las separó el docente; sin ellas, de una en una. */
export function pagesOf(questions: AskedQuestion[]): AskedQuestion[][] {
  if (!questions.some((q) => q.page)) return questions.map((q) => [q]);
  const pages: AskedQuestion[][] = [];
  for (const q of questions) {
    const last = pages.at(-1);
    if (last && !q.page) last.push(q);
    else pages.push([q]);
  }
  return pages;
}

export function isEmpty(q: AskedQuestion, answer: SurveyAnswer | undefined): boolean {
  if (answer === undefined || answer === '') return true;
  if (Array.isArray(answer)) return answer.length === 0;
  if (typeof answer === 'object')
    return Object.keys(answer).length < (q.required ? (q.rows?.length ?? 0) : 1);
  return typeof answer === 'string' && answer.trim() === '';
}
