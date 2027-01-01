import { buttonTexts } from '../ui/dialogTexts';
import { useEffect, useRef, useState } from 'react';

import { ApiError } from '../http';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import {
  type AskedQuestion,
  read,
  type Room,
  roomOf,
  send,
  type SurveyAnswer,
  type SurveyState,
} from './api';
import { Bar } from './Choice';
import { card } from './common';
import { QuestionInput } from './QuestionInput';
import { asked, isEmpty, pagesOf } from './surveyFlow';
import { QuestionResults, Results } from './SurveyResults';
import { texts } from './texts';
import { useSay } from '../template';

const t = texts.survey;

export function Survey({ courseId, itemId }: { courseId: string; itemId: string }) {
  const room = roomOf('survey', courseId, itemId);
  const [shown, error, setShown] = useLoad((signal) => read<SurveyState>(room, signal), room);
  const [changing, setChanging] = useState(false);
  if (shown === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;
  if (shown.staff)
    return (
      <div className="grid gap-5">
        <Results room={room} shown={shown} />
      </div>
    );

  const answering = shown.open && (!shown.answered || changing);
  return (
    <div className="grid gap-5">
      {answering ? (
        <Answer
          room={room}
          survey={shown}
          onSent={(next) => {
            setShown(next);
            setChanging(false);
          }}
        />
      ) : (
        <>
          <p
            role="status"
            className={shown.answered ? 'text-ok text-lg font-semibold' : 'font-semibold'}
          >
            {shown.answered ? t.thanks : t.closed}
          </p>
          {shown.can_change && (
            <Button look="plain" className="justify-self-start" onClick={() => setChanging(true)}>
              {t.change}
            </Button>
          )}
          {shown.results ? (
            shown.results.length === 0 ? (
              <p className="text-muted">{t.fewYet}</p>
            ) : (
              <>
                <h2 className="text-2xl font-bold">{t.whole}</h2>
                <QuestionResults questions={shown.questions} results={shown.results} />
              </>
            )
          ) : (
            shown.shares === 'CLOSED' && <p className="text-muted">{t.resultsAtClose}</p>
          )}
        </>
      )}
    </div>
  );
}

/** Por partes, con una barra que dice cuánto falta. Sin `room` es la vista previa: se puede recorrer, pero no envía. */
export function Answer({
  room,
  survey,
  onSent,
}: {
  room: Room | null;
  survey: Pick<
    SurveyState,
    'text' | 'anonymous' | 'questions' | 'mine' | 'mine_files' | 'can_change'
  > & { change?: boolean };
  onSent?: (next: SurveyState) => void;
}) {
  const say = useSay();
  const [answers, setAnswers] = useState<Record<string, SurveyAnswer>>(survey.mine ?? {});
  const [step, setStep] = useState(0);
  const [missing, setMissing] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [finished, setFinished] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  const mine = asked(survey.questions, answers);
  // Una página que se queda sin preguntas no se muestra. Se separan antes: ocultar una no junta otras dos
  const pages = pagesOf(survey.questions)
    .map((page) => page.filter((q) => mine.includes(q)))
    .filter((page) => page.length > 0);
  const at = Math.min(step, Math.max(0, pages.length - 1));
  const page = pages[at] ?? [];
  const last = at >= pages.length - 1;

  const go = (to: number) => {
    setStep(to);
    panel.current?.scrollIntoView({ block: 'nearest' });
  };
  const form = useSubmit(async () => {
    const lacking = page.filter((q) => q.required && isEmpty(q, answers[q.id])).map((q) => q.id);
    setMissing(lacking);
    if (lacking.length > 0) return;
    if (!last) {
      go(at + 1);
      return;
    }
    if (room === null) {
      setFinished(true);
      return;
    }
    const sent = Object.fromEntries(
      mine.flatMap((q): [string, SurveyAnswer][] => {
        const answer = answers[q.id];
        return answer === undefined || (Array.isArray(answer) && answer.length === 0)
          ? []
          : [[q.id, answer]];
      }),
    );
    try {
      onSent?.(await send<SurveyState>('POST', room, { answers: sent }));
    } catch (e) {
      // Vuelve a la parte donde está el primer error
      const wrong = e instanceof ApiError ? Object.keys(e.fields) : [];
      const back = pages.findIndex((p) => p.some((q) => wrong.includes(`answers.${q.id}`)));
      if (back >= 0) go(back);
      throw e;
    }
  });
  useEffect(() => {
    if (missing.length > 0)
      panel.current?.querySelector('[aria-invalid="true"]')?.scrollIntoView({ block: 'center' });
  }, [missing]);

  if (finished)
    return (
      <div className={card} role="status">
        <p className="text-ok text-lg font-semibold">{t.thanks}</p>
        <p className="text-muted">{t.previewDone}</p>
        <Button
          look="plain"
          className="justify-self-start"
          onClick={() => {
            setFinished(false);
            setAnswers({});
            setStep(0);
          }}
        >
          {t.again}
        </Button>
      </div>
    );

  const put = (q: AskedQuestion, value: SurveyAnswer) => {
    setMissing((now) => now.filter((id) => id !== q.id));
    setAnswers((now) => ({ ...now, [q.id]: value }));
  };
  return (
    <div ref={panel} className="max-w-3xl scroll-m-4">
      <form className={card} noValidate onSubmit={form.onSubmit}>
        {at === 0 && survey.text && <RichText text={survey.text} />}
        {at === 0 && (
          <p className="bg-soft rounded-xl px-4 py-3">
            {say(survey.anonymous ? t.anonymous : t.named)}{' '}
            {(survey.change ?? survey.can_change) ? t.until : t.once}
          </p>
        )}
        {pages.length > 1 && (
          <div className="grid gap-1">
            <Bar part={at + 1} total={pages.length} />
            <p role="status" className="text-muted text-[0.9375rem] tabular-nums">
              {t.step(at + 1, pages.length)}
            </p>
          </div>
        )}
        {page.map((q) => (
          <QuestionInput
            key={q.id}
            q={q}
            value={answers[q.id]}
            onChange={(value) => put(q, value)}
            error={missing.includes(q.id) ? t.missing : form.fields[`answers.${q.id}`]}
            room={room}
            files={(survey.mine_files ?? []).filter((f) => {
              const own = answers[q.id];
              return Array.isArray(own) && own.includes(f.id);
            })}
            onBusy={setUploading}
          />
        ))}
        {form.message && <Notice>{form.message}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button
            type="submit"
            disabled={form.busy || uploading}
            reason={uploading && buttonTexts.uploading}
          >
            {last ? t.send : t.next}
          </Button>
          {at > 0 && (
            <Button look="plain" onClick={() => go(at - 1)}>
              {t.previous}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
