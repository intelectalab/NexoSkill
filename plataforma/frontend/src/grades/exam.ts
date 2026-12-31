import { when } from '../dates';
import type { QuizSettings } from './api';
import { examTexts } from './examTexts';

const { say, warn } = examTexts;

export interface Window {
  opens_at: string | null;
  closes_at: string | null;
}

export const questionsIn = (quiz: Pick<QuizSettings, 'questions' | 'picks'>) =>
  quiz.questions.length + quiz.picks.reduce((n, p) => n + Number(p.count), 0);

export const pointsIn = (quiz: Pick<QuizSettings, 'questions' | 'picks'>) =>
  Math.round(
    100 *
      (quiz.questions.reduce((n, x) => n + Number(x.points), 0) +
        quiz.picks.reduce((n, p) => n + Number(p.count) * Number(p.points), 0)),
  ) / 100;

/** Todo lo elegido, dicho en frases. */
export function summary(
  quiz: QuizSettings,
  { opens_at: from, closes_at: to }: Window,
  opens: string[] = [],
): string {
  const minutes = Number(quiz.minutes);
  return [
    from && to
      ? say.window(when(from), when(to))
      : from
        ? say.opens(when(from))
        : to
          ? say.until(when(to))
          : opens.length === 0 && say.always,
    ...opens.map((one) => `${one}.`),
    minutes > 0 ? say.lasts(minutes) : say.noLimit,
    modeOf(quiz) === 'FORWARD' &&
      Number(quiz.question_seconds) > 0 &&
      say.each(Number(quiz.question_seconds)),
    minutes > 0 && quiz.expired === 'GRACE' && say.grace(Number(quiz.grace)),
    minutes > 0 && quiz.expired === 'DISCARD' && say.discard,
    Number(quiz.attempts) === 1 ? say.one : say.many(Number(quiz.attempts)),
    say.size(questionsIn(quiz), pointsIn(quiz)),
    Number(quiz.wrong_penalty) > 0 && say.penalty(Number(quiz.wrong_penalty)),
    quiz.sequential && say.forward,
    quiz.has_code && say.code,
    quiz.networks.some((n) => n.trim() !== '') && say.networks,
    Number(quiz.max_exits) > 0 && say.exits(Number(quiz.max_exits)),
  ]
    .filter(Boolean)
    .join(' ');
}

/** Lo que no dejaría publicar, y lo que conviene mirar dos veces. */
export function warnings(quiz: QuizSettings, { opens_at: from, closes_at: to }: Window) {
  const fix: string[] = [];
  const review: string[] = [];
  const minutes = Number(quiz.minutes);
  const count = questionsIn(quiz);
  const open = from && to ? Math.round((Date.parse(to) - Date.parse(from)) / 60_000) : null;
  if (count === 0) fix.push(warn.empty);
  if (open !== null && open <= 0) fix.push(warn.order);
  else if (open !== null && minutes > open) fix.push(warn.window(minutes, open));
  if (minutes > 0 && count > 0 && minutes / count < 1.2) review.push(warn.short(minutes / count));
  if (quiz.behaviour !== 'DEFERRED' && Number(quiz.attempts) > 1) review.push(warn.again);
  else if (quiz.answers === 'END' && to !== null) review.push(warn.others);
  return { fix, review };
}

export type Mode = keyof typeof examTexts.form.modes;

/** Cómo lo rinde el alumno, con nombre: solo es un atajo a dos ajustes. */
export const modes: Record<Mode, Pick<QuizSettings, 'per_page' | 'sequential'>> = {
  BACK: { per_page: 1, sequential: false },
  ALL: { per_page: 0, sequential: false },
  FORWARD: { per_page: 1, sequential: true },
};
export const modeOf = (quiz: Pick<QuizSettings, 'per_page' | 'sequential'>) =>
  (Object.keys(modes) as Mode[]).find(
    (key) => modes[key].per_page === quiz.per_page && modes[key].sequential === quiz.sequential,
  ) ?? 'OTHER';

type Preset = keyof typeof examTexts.form.presetNames;

/** Puntos de partida. No tocan las preguntas, el peso ni la clave. */
export function preset(quiz: QuizSettings, name: Preset, closes: boolean): QuizSettings {
  const base: QuizSettings = {
    ...quiz,
    attempts: 1,
    policy: 'BEST',
    behaviour: 'DEFERRED',
    sequential: false,
    per_page: 1,
    question_seconds: null,
    expired: 'SUBMIT',
    wrong_penalty: 0,
    max_exits: null,
    // Con fecha de cierre, nadie ve las respuestas mientras otros siguen
    answers: closes ? 'CLOSE' : 'END',
  };
  switch (name) {
    case 'free':
      return { ...base, minutes: '', attempts: 10, behaviour: 'IMMEDIATE', answers: 'END' };
    case 'graded':
      return { ...base, minutes: 60 };
    case 'final':
      return { ...base, minutes: 120, sequential: true, max_exits: 3 };
    case 'admission':
      return { ...base, minutes: 180, wrong_penalty: 25 };
  }
}
