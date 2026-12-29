import { Empty } from '../ui/Empty';
import { ArrowDown, ArrowUp, Plus, Sparkles, X } from 'lucide-react';
import { useContext, useEffect, useState } from 'react';

import { texts as aiTexts } from '../ai/texts';
import { WriteQuestions } from '../ai/WriteQuestions';
import { asApiError } from '../http';
import { useMay } from '../permissions';
import { TemplateContext } from '../template';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { plain } from '../ui/plain';
import { WithFormulas } from '../ui/RichText';
import { Select } from '../ui/Select';
import { type Bank, type QuestionRow, questions } from './api';
import { kinds } from './kinds';
import { Thumb } from './Picture';
import { moved } from './kinds/rows';
import { texts } from './texts';

const t = texts.picker;

export interface Picked {
  id: string;
  kind: string;
  stem: string;
}

/** Elige y ordena las preguntas de una actividad, del banco del curso o del general. */
export function QuestionPicker({
  courseId,
  picked,
  onChange,
  error,
  max = 20,
  label = t.label,
  games = true,
  without = [],
  writes = true,
}: {
  /** Null: solo del banco general. */
  courseId: string | null;
  picked: Picked[];
  onChange: (next: Picked[]) => void;
  error?: string | undefined;
  max?: number;
  label?: string;
  /** Un cuestionario no los admite: dicen al momento si acertó. */
  games?: boolean;
  /** Otros tipos que no sirven ahí. */
  without?: readonly string[];
  /** Deja crear otras con IA sin salir de aquí. */
  writes?: boolean;
}) {
  const { ai = false } = useContext(TemplateContext);
  const offers = useMay('bank.edit') && ai && writes;
  const [bank, setBank] = useState<Bank | null>(null);
  const [writing, setWriting] = useState(false);
  const [source, setSource] = useState<keyof typeof t.sources>(
    courseId === null ? 'general' : 'course',
  );
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<QuestionRow[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        questions
          .bank(source === 'course' ? courseId : null, controller.signal)
          .then((from) => {
            if (!controller.signal.aborted) setBank(from);
            return questions.list(from.id, { q: query, status: 'PUBLISHED' }, controller.signal);
          })
          .then(
            (page) => {
              setFound(page.data);
              setProblem(null);
            },
            (e: unknown) => {
              if (!controller.signal.aborted) setProblem(asApiError(e).message);
            },
          );
      },
      query === '' ? 0 : 250,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [courseId, source, query]);

  const icon =
    'hover:bg-surface grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-30';
  const free =
    found?.filter(
      (q) =>
        !picked.some((p) => p.id === q.id) &&
        (games || kinds[q.kind]?.Play === undefined) &&
        !without.includes(q.kind),
    ) ?? [];

  return (
    <fieldset className="grid gap-4">
      <legend className="mb-2 font-semibold">{label}</legend>
      {error && (
        <p className="text-bad font-semibold" aria-invalid="true">
          {error}
        </p>
      )}
      {picked.length === 0 ? (
        <Empty>{t.none}</Empty>
      ) : (
        <ol className="grid gap-2">
          {picked.map((q, i) => (
            <li
              key={q.id}
              className="bg-soft flex flex-wrap items-center gap-x-2 rounded-xl py-1 pr-1 pl-4"
            >
              <span className="text-muted tabular-nums">{i + 1}.</span>
              <span className="min-w-0 flex-1 basis-48">
                <span className="line-clamp-2 break-words">
                  <WithFormulas text={q.stem} />
                </span>
                <span className="text-muted text-[0.9375rem]">{kinds[q.kind]?.name}</span>
              </span>
              <span className="ml-auto flex shrink-0">
                <button
                  type="button"
                  className={icon}
                  aria-label={t.up(plain(q.stem))}
                  disabled={i === 0}
                  onClick={() => onChange(moved(picked, i, i - 1))}
                >
                  <ArrowUp aria-hidden="true" className="size-5" />
                </button>
                <button
                  type="button"
                  className={icon}
                  aria-label={t.down(plain(q.stem))}
                  disabled={i === picked.length - 1}
                  onClick={() => onChange(moved(picked, i, i + 1))}
                >
                  <ArrowDown aria-hidden="true" className="size-5" />
                </button>
                <button
                  type="button"
                  className={icon}
                  aria-label={t.remove(plain(q.stem))}
                  onClick={() => onChange(picked.filter((p) => p.id !== q.id))}
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              </span>
            </li>
          ))}
        </ol>
      )}

      {picked.length < max && (
        <div className="border-line grid gap-3 rounded-xl border p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {courseId !== null && (
              <Select
                label={t.source}
                options={t.sources}
                value={source}
                onChange={(e) => {
                  setFound(null);
                  setSource(e.target.value as keyof typeof t.sources);
                }}
              />
            )}
            <Field
              label={t.search}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              // Enter busca; no envía la actividad
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault();
              }}
            />
          </div>
          {offers && bank !== null && (
            <Button look="plain" className="justify-self-start" onClick={() => setWriting(true)}>
              <Sparkles aria-hidden="true" className="-ml-1 inline size-5" /> {aiTexts.write.open}
            </Button>
          )}
          {writing && bank !== null && (
            <WriteQuestions
              bank={bank}
              without={without}
              onClose={() => setWriting(false)}
              onSaved={(saved) => {
                setWriting(false);
                onChange([...picked, ...saved].slice(0, max));
              }}
            />
          )}
          {problem && <Notice>{problem}</Notice>}
          {found === null && !problem && <p role="status">{texts.loading}</p>}
          {found?.length === 0 && (
            <p className="text-muted">{query ? texts.bank.noResults : t.empty}</p>
          )}
          <ul className="divide-line max-h-72 divide-y overflow-y-auto">
            {free.map((q) => (
              <li key={q.id}>
                <button
                  type="button"
                  aria-label={`${t.add}: ${plain(q.stem)}`}
                  onClick={() => onChange([...picked, { id: q.id, kind: q.kind, stem: q.stem }])}
                  className="hover:bg-soft flex min-h-14 w-full items-center gap-3 px-2 py-2 text-left"
                >
                  <Plus aria-hidden="true" className="text-brand-ink size-5 shrink-0" />
                  {q.figure && <Thumb url={q.figure} />}
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 break-words">
                      <WithFormulas text={q.stem} />
                    </span>
                    <span className="text-muted text-[0.9375rem]">
                      {kinds[q.kind]?.name} · {q.topic} · {texts.bank.level(q.level)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </fieldset>
  );
}
