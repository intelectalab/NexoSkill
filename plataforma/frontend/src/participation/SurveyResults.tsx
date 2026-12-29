import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { FileLine } from '../grades/Task';
import { hrefOf } from '../router';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { type AskedQuestion, read, type Room, type SurveyResult, type SurveyState } from './api';
import { Bar } from './Choice';
import { card, PlainText } from './common';
import { numbers, range } from './surveyFlow';
import { texts } from './texts';

const t = texts.survey;
type Before = Partial<Record<string, SurveyResult>>;

const share = (n: number, total: number) => (total === 0 ? 0 : Math.round((100 * n) / total));

/** Lo que ve el docente: cifras, un gráfico por pregunta, Excel y comparación. */
export function Results({ room, shown }: { room: Room; shown: SurveyState }) {
  const [comparing, setComparing] = useState(false);
  const [before, setBefore] = useState<Before>({});
  const results = shown.results ?? [];
  const first = (kind: AskedQuestion['kind']) =>
    results.find((r) => shown.questions.find((q) => q.id === r.id)?.kind === kind);
  const stars = first('STARS')?.average;
  const recommend = first('NPS')?.recommend;
  const figures = [
    { label: t.responded, value: t.of(Number(shown.answered), shown.students ?? 0) },
    ...(typeof stars === 'number' ? [{ label: t.score, value: t.scoreOf(stars) }] : []),
    ...(typeof recommend === 'number'
      ? [{ label: t.recommend, value: t.percent(recommend), hint: t.recommendHint }]
      : []),
  ];
  return (
    <>
      <dl className="grid gap-3 sm:grid-cols-3">
        {figures.map((f) => (
          <div key={f.label} className="border-line bg-surface rounded-2xl border p-5">
            <dt className="text-muted">{f.label}</dt>
            <dd className="text-2xl font-bold tabular-nums">{f.value}</dd>
            {f.hint && <dd className="text-muted text-[0.9375rem]">{f.hint}</dd>}
          </div>
        ))}
      </dl>
      {Number(shown.waiting) > 0 && (
        <p className="text-muted">{t.waiting(Number(shown.waiting))}</p>
      )}
      <QuestionResults questions={shown.questions} results={results} before={before} />
      {results.length > 0 && (
        <div className="flex flex-wrap gap-3">
          <a
            href={hrefOf(`/api/v1${room}/export`)}
            className="border-muted hover:bg-soft rounded-button inline-flex min-h-12 items-center border px-5 font-semibold no-underline"
          >
            {t.excel}
          </a>
          {!comparing && (
            <Button look="plain" onClick={() => setComparing(true)}>
              {t.compare}
            </Button>
          )}
        </div>
      )}
      {comparing && <Compare room={room} onBefore={setBefore} />}
    </>
  );
}

function Compare({ room, onBefore }: { room: Room; onBefore: (before: Before) => void }) {
  const [others, error] = useLoad(
    (signal) =>
      read<{ course: string; item: string; title: string; course_title: string; same: number }[]>(
        `${room}/comparable`,
        signal,
      ),
    room,
  );
  const [picked, setPicked] = useState('');
  const [shown, setShown] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  if (others === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;
  if (others.length === 0) return <Empty>{t.nothingToCompare}</Empty>;
  const pick = (key: string) => {
    setPicked(key);
    setShown(null);
    setProblem(null);
    onBefore({});
    if (key === '') return;
    read<{ shown: number; results: Before }>(`${room}/compare/${key}`).then(
      (r) => {
        onBefore(r.results);
        setShown(r.shown);
      },
      (e: unknown) => setProblem(e instanceof Error ? e.message : null),
    );
  };
  return (
    <div className="grid max-w-xl gap-2">
      <Select
        label={t.compareWith}
        options={{
          '': t.choose,
          ...Object.fromEntries(
            others.map((o) => [
              `${o.course}/${o.item}`,
              `${o.course_title}: ${o.title} (${t.same(o.same)})`,
            ]),
          ),
        }}
        value={picked}
        onChange={(e) => pick(e.target.value)}
      />
      {problem && <Notice>{problem}</Notice>}
      <p role="status" className="text-muted">
        {shown !== null && t.compared(shown)}
      </p>
    </div>
  );
}

export function QuestionResults({
  questions,
  results,
  before = {},
}: {
  questions: AskedQuestion[];
  results: SurveyResult[];
  before?: Before;
}) {
  return results.map((r) => {
    const q = questions.find((x) => x.id === r.id);
    return q && <Result key={r.id} q={q} r={r} before={before[r.id]} />;
  });
}

interface Line {
  label: string;
  n: number;
  was: number | null;
}

function Result({
  q,
  r,
  before,
}: {
  q: AskedQuestion;
  r: SurveyResult;
  before: SurveyResult | undefined;
}) {
  const span = numbers[q.kind];
  const labels = span
    ? range(span).map(String)
    : q.kind === 'YESNO'
      ? t.yesNo.map((o) => o.text)
      : q.options.map((o) => o.text);
  const old = before && before.answers > 0 ? before : undefined;
  const lines: Line[] = (r.counts ?? []).map((n, i) => ({
    label: labels[i] ?? '',
    n,
    was: old?.counts ? share(old.counts[i] ?? 0, old.answers) : null,
  }));
  // Lo que se eligió más, primero; una escala conserva su orden
  if (!span) lines.sort((a, b) => b.n - a.n);
  const most = q.kind === 'NPS' ? 10 : 5;
  return (
    <section className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="min-w-0 text-lg font-bold break-words">
          <RichText text={q.text} />
        </h2>
        <span className="text-muted">{t.count(r.answers)}</span>
      </div>
      {r.answers === 0 && <Empty>{t.none}</Empty>}
      {typeof r.average === 'number' && (
        <p className="font-semibold">
          {t.averageOf(r.average, most)}
          <Was
            value={typeof old?.average === 'number' ? old.average.toLocaleString('es-PE') : null}
          />
        </p>
      )}
      {r.answers > 0 && lines.length > 0 && (
        <ul className="grid gap-3">
          {lines.map((l) => (
            <li key={l.label} className="grid gap-1">
              <span className="flex justify-between gap-3">
                <span className="min-w-0 break-words">{l.label}</span>
                <span className="shrink-0 font-semibold tabular-nums">
                  {t.percent(share(l.n, r.answers))}
                  <span className="text-muted font-normal"> · {l.n}</span>
                  <Was value={l.was === null ? null : t.percent(l.was)} />
                </span>
              </span>
              <Bar part={l.n} total={r.answers} />
            </li>
          ))}
        </ul>
      )}
      {r.answers > 0 && r.rows && (
        <ul className="grid gap-3">
          {(q.rows ?? []).map((row, i) => {
            const now = r.rows?.[i]?.average ?? null;
            const was = old?.rows?.[i]?.average ?? null;
            return (
              <li key={row.id} className="grid gap-1">
                <span className="flex justify-between gap-3">
                  <span className="min-w-0 break-words">{row.text}</span>
                  <span className="shrink-0 font-semibold tabular-nums">
                    {now === null ? '' : t.scoreOf(now)}
                    <Was value={was === null ? null : was.toLocaleString('es-PE')} />
                  </span>
                </span>
                <Bar part={now ?? 0} total={5} />
              </li>
            );
          })}
        </ul>
      )}
      {r.answers > 0 && r.places && (
        <ol className="grid gap-2">
          {q.options
            .map((o, i) => ({ text: o.text, at: r.places?.[i] ?? null }))
            .sort((a, b) => (a.at ?? 99) - (b.at ?? 99))
            .map((o) => (
              <li key={o.text} className="flex justify-between gap-3">
                <span className="min-w-0 break-words">{o.text}</span>
                <span className="text-muted shrink-0">{o.at !== null && t.place(o.at)}</span>
              </li>
            ))}
        </ol>
      )}
      {r.texts && r.texts.length > 0 && (
        <ul className="divide-line max-h-96 divide-y overflow-y-auto">
          {r.texts.map((x, i) => (
            <li key={i} className="py-3">
              <PlainText text={x.text} />
              {x.name && <p className="text-muted text-[0.9375rem]">{x.name}</p>}
            </li>
          ))}
        </ul>
      )}
      {r.files && r.files.length > 0 && (
        <ul className="grid gap-2">
          {r.files.map((f) => (
            <FileLine key={f.id} file={f.by ? { ...f, name: `${f.by}: ${f.name}` } : f} />
          ))}
        </ul>
      )}
    </section>
  );
}

const Was = ({ value }: { value: string | null }) =>
  value !== null && <span className="text-muted ml-2 font-normal">{t.before(value)}</span>;
