import { useState } from 'react';

import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { read, roomOf, send, type SurveyAnswer, type SurveyState } from './api';
import { Bar } from './Choice';
import { card, PlainText } from './common';
import { texts } from './texts';

const t = texts.survey;

export function Survey({ courseId, itemId }: { courseId: string; itemId: string }) {
  const room = roomOf('survey', courseId, itemId);
  const [shown, error, setShown] = useLoad((signal) => read<SurveyState>(room, signal), room);
  if (shown === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;

  return (
    <div className="grid gap-5">
      {shown.text && <RichText text={shown.text} />}
      {shown.staff ? (
        <Results shown={shown} />
      ) : shown.answered ? (
        <p role="status" className="text-ok text-lg font-semibold">
          {t.thanks}
        </p>
      ) : shown.open ? (
        <Answer room={room} shown={shown} onSent={setShown} />
      ) : (
        <p className="font-semibold">{t.closed}</p>
      )}
    </div>
  );
}

function Answer({
  room,
  shown,
  onSent,
}: {
  room: string;
  shown: SurveyState;
  onSent: (next: SurveyState) => void;
}) {
  const [answers, setAnswers] = useState<Record<string, SurveyAnswer>>({});
  const form = useSubmit(async () => {
    onSent(await send<SurveyState>('POST', room, { answers }));
  });
  const set = (id: string, value: SurveyAnswer) => setAnswers({ ...answers, [id]: value });

  return (
    <form className={card} noValidate onSubmit={form.onSubmit}>
      <p className="bg-soft rounded-xl px-4 py-3">
        {shown.anonymous ? t.anonymous : t.named} {t.once}
      </p>
      {shown.questions.map((q) => {
        const label = `${q.text}${q.required ? '' : ` ${t.optional}`}`;
        const problem = form.fields[`answers.${q.id}`];
        const value = answers[q.id];
        if (q.kind === 'TEXT')
          return (
            <TextArea
              key={q.id}
              label={label}
              rows={3}
              maxLength={2000}
              value={typeof value === 'string' ? value : ''}
              onChange={(e) => set(q.id, e.target.value)}
              error={problem}
            />
          );
        const choices: { id: string | number; text: string }[] =
          q.kind === 'SCALE' ? [1, 2, 3, 4, 5].map((n) => ({ id: n, text: String(n) })) : q.options;
        const many = Array.isArray(value) ? value : [];
        return (
          <fieldset key={q.id} className="grid gap-1">
            <legend className="mb-1 font-semibold break-words">{label}</legend>
            {q.kind === 'SCALE' && <p className="text-muted">{t.scale}</p>}
            <div className={q.kind === 'SCALE' ? 'flex flex-wrap gap-x-5' : 'grid'}>
              {choices.map((o) =>
                q.kind === 'MANY' ? (
                  <Check
                    key={o.id}
                    checked={many.includes(String(o.id))}
                    onChange={(e) =>
                      set(
                        q.id,
                        e.target.checked ? [...many, String(o.id)] : many.filter((x) => x !== o.id),
                      )
                    }
                  >
                    {o.text}
                  </Check>
                ) : (
                  <label key={o.id} className="flex min-h-11 items-start gap-3">
                    <input
                      type="radio"
                      name={q.id}
                      checked={value === o.id}
                      onChange={() => set(q.id, o.id)}
                      className="accent-brand mt-0.5 size-6 shrink-0"
                    />
                    <span>{o.text}</span>
                  </label>
                ),
              )}
            </div>
            {problem && (
              <p className="text-bad font-semibold" aria-invalid="true">
                {problem}
              </p>
            )}
          </fieldset>
        );
      })}
      {form.message && <Notice>{form.message}</Notice>}
      <Button type="submit" className="justify-self-start" disabled={form.busy}>
        {t.send}
      </Button>
    </form>
  );
}

function Results({ shown }: { shown: SurveyState }) {
  return (
    <>
      <p className="text-lg font-semibold">
        {t.answered(Number(shown.answered), shown.students ?? 0)}
      </p>
      {Number(shown.waiting) > 0 && (
        <p className="text-muted">{t.waiting(Number(shown.waiting))}</p>
      )}
      {shown.results?.map((r) => {
        const q = shown.questions.find((x) => x.id === r.id);
        if (!q) return null;
        const labels =
          q.kind === 'SCALE' ? ['1', '2', '3', '4', '5'] : q.options.map((o) => o.text);
        return (
          <section key={r.id} className={card}>
            <h2 className="text-xl font-bold break-words">{q.text}</h2>
            {r.answers === 0 && <p className="text-muted">{t.none}</p>}
            {typeof r.average === 'number' && (
              <p className="font-semibold">{t.average(r.average)}</p>
            )}
            {r.answers > 0 && r.counts && (
              <ul className="grid gap-3">
                {r.counts.map((n, i) => (
                  <li key={i} className="grid gap-1">
                    <span className="flex justify-between gap-3">
                      <span className="min-w-0 break-words">{labels[i]}</span>
                      <span className="tabular-nums">{n}</span>
                    </span>
                    <Bar part={n} total={r.answers} />
                  </li>
                ))}
              </ul>
            )}
            {r.texts && r.texts.length > 0 && (
              <ul className="divide-line divide-y">
                {r.texts.map((x, i) => (
                  <li key={i} className="py-3">
                    <PlainText text={x.text} />
                    {x.name && <p className="text-muted text-[15px]">{x.name}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </>
  );
}
