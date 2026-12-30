import { Empty } from '../ui/Empty';
import { ArrowDown, ArrowUp, Eye, Plus, Sparkles, Upload, X } from 'lucide-react';
import { type ReactNode, useContext, useEffect, useRef, useState } from 'react';

import { texts as aiTexts } from '../ai/texts';
import { WriteQuestions } from '../ai/WriteQuestions';
import { asApiError } from '../http';
import { useMay } from '../permissions';
import { TemplateContext } from '../template';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { plain } from '../ui/plain';
import { WithFormulas } from '../ui/RichText';
import { Select } from '../ui/Select';
import { useSubmit } from '../ui/useSubmit';
import { type Bank, type QuestionRow, questions } from './api';
import { categoryOptions } from './categories';
import { kinds } from './kinds';
import { Saved, type Taken } from './import/Saved';
import { LookQuestion } from './LookQuestion';
import { NewHere } from './NewHere';
import { Thumb } from './Picture';
import { moved } from './kinds/rows';
import { TakeHere } from './TakeHere';
import { texts } from './texts';

const t = texts.picker;

export interface Picked {
  id: string;
  kind: string;
  stem: string;
}

/** Los que se juegan: dicen al momento si acertó. */
const playable = Object.keys(kinds).filter((code) => kinds[code]?.Play !== undefined);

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
  above,
  beside,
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
  /** Lo que vale para todas las elegidas, encima de la lista. */
  above?: ReactNode;
  /** Lo propio de cada elegida, en su fila. */
  beside?: (question: Picked, at: number) => ReactNode;
}) {
  const { ai = false } = useContext(TemplateContext);
  const edits = useMay('bank.edit');
  const offers = edits && ai && writes;
  const [bank, setBank] = useState<Bank | null>(null);
  const [writing, setWriting] = useState(false);
  const [source, setSource] = useState<keyof typeof t.sources>(
    courseId === null ? 'general' : 'course',
  );
  /** Ya eligió dónde buscar. */
  const touched = useRef(false);
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState('');
  const [subs, setSubs] = useState(true);
  const [creating, setCreating] = useState(false);
  const [taking, setTaking] = useState(false);
  const [taken, setTaken] = useState<Taken | null>(null);
  /** Sube al escribir o publicar una: la lista se vuelve a pedir. */
  const [round, setRound] = useState(0);
  const [total, setTotal] = useState(0);
  /** Las que no salen aquí porque nadie las publicó: callarlo parece un fallo. */
  const [drafts, setDrafts] = useState(0);
  const [found, setFound] = useState<QuestionRow[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const fits = (q: Picked) =>
    !picked.some((p) => p.id === q.id) &&
    (games || kinds[q.kind]?.Play === undefined) &&
    !without.includes(q.kind);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        questions
          .bank(source === 'course' ? courseId : null, controller.signal)
          .then((from) => {
            if (!controller.signal.aborted) setBank(from);
            const here = {
              q: query,
              topic: from.topics.some((x) => x.id === topic) ? topic : '',
              subs: subs ? '' : '0',
            };
            return Promise.all([
              questions.list(from.id, { ...here, status: 'PUBLISHED' }, controller.signal),
              questions.list(from.id, { ...here, status: 'DRAFT' }, controller.signal),
            ]);
          })
          .then(
            ([page, waiting]) => {
              const nothing = page.meta.total === 0 && (waiting.meta.drafts ?? 0) === 0;
              if (nothing && source === 'course' && !touched.current && query === '') {
                // Un curso nuevo no tiene banco propio: se empieza por el que tiene preguntas
                touched.current = true;
                setSource('general');
                return;
              }
              setFound(page.data);
              setTotal(page.meta.total);
              setDrafts(waiting.meta.drafts ?? 0);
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
  }, [courseId, source, query, topic, subs, round]);

  const filter = { q: query, topic, subs: subs ? '' : '0' };
  const publish = useSubmit(async () => {
    if (bank === null) return;
    await questions.several(bank.id, 'publish', {
      ids: null,
      filter: { ...filter, status: 'DRAFT' },
    });
    setRound((n) => n + 1);
  });
  /** Todas las del filtro, también las que no caben en la lista. */
  const addAll = useSubmit(async () => {
    if (bank === null) return;
    let all: QuestionRow[] = [];
    for (let page = 1, pages = 1; page <= pages && picked.length + all.length < max; page++) {
      const next = await questions.list(bank.id, { ...filter, status: 'PUBLISHED', page });
      all = [...all, ...next.data.filter(fits)];
      pages = next.meta.pages;
    }
    onChange([...picked, ...all.map(({ id, kind, stem }) => ({ id, kind, stem }))].slice(0, max));
  });

  /** Lo traído queda elegido al guardarlo; si se deshace, sale. */
  const take = (next: Taken) => {
    setTaken(next);
    setRound((n) => n + 1);
    const ids = next.questions.map((q) => q.id);
    if (next.undone !== null) onChange(picked.filter((q) => !ids.includes(q.id)));
    else if (next.published) onChange([...picked, ...next.questions.filter(fits)].slice(0, max));
    else if (courseId !== null) {
      // En borrador no se eligen: se deja a la vista el banco donde quedaron, con el botón de publicarlas
      touched.current = true;
      setSource('course');
      setQuery('');
      setTopic('');
    }
  };
  /** Se lee una de las elegidas o una de las que se ofrecen, con las de su misma lista. */
  const [looking, setLooking] = useState<{ list: string[]; at: number } | null>(null);
  const [editing, setEditing] = useState<{ id: string; course: string | null } | null>(null);
  const chosen = taken?.questions.filter((q) => picked.some((p) => p.id === q.id)).length ?? 0;

  const icon =
    'hover:bg-surface grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-30';
  const free = found?.filter(fits) ?? [];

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
        <>
          {above}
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
                <span className="ml-auto flex flex-wrap items-center justify-end">
                  {beside?.(q, i)}
                  <button
                    type="button"
                    className={icon}
                    aria-label={texts.look.openOne(plain(q.stem))}
                    onClick={() => setLooking({ list: picked.map((p) => p.id), at: i })}
                  >
                    <Eye aria-hidden="true" className="size-5" />
                  </button>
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
        </>
      )}

      {taken && (
        <div className="grid gap-2">
          <Saved taken={taken} onChange={take} />
          {taken.published && taken.undone === null && chosen < taken.questions.length && (
            <p>{t.taken(chosen, taken.questions.length)}</p>
          )}
        </div>
      )}
      {taking && <TakeHere courseId={courseId} onTaken={take} onClose={() => setTaking(false)} />}
      {picked.length < max && (
        <div className="border-line grid gap-3 rounded-xl border p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {courseId !== null && (
              <Select
                label={t.source}
                options={t.sources}
                value={source}
                onChange={(e) => {
                  touched.current = true;
                  setFound(null);
                  setTopic('');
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
            {(bank?.topics.length ?? 0) > 0 && (
              <Select
                label={texts.bank.topic}
                options={{ '': texts.bank.allTopics, ...categoryOptions(bank?.topics ?? []) }}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              />
            )}
            {topic !== '' && (
              <div className="self-end">
                <Check checked={subs} onChange={(e) => setSubs(e.target.checked)}>
                  {texts.bank.subs}
                </Check>
              </div>
            )}
          </div>
          {courseId !== null && <p className="text-muted">{t.about[source]}</p>}
          <div className="flex flex-wrap gap-2.5 empty:hidden">
            {edits && writes && (
              <Button look="plain" onClick={() => setCreating(true)}>
                <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.here}
              </Button>
            )}
            {edits && writes && (
              <Button look="plain" onClick={() => setTaking(true)}>
                <Upload aria-hidden="true" className="-ml-1 inline size-5" /> {texts.import.open}
              </Button>
            )}
            {offers && bank !== null && (
              <Button look="plain" onClick={() => setWriting(true)}>
                <Sparkles aria-hidden="true" className="-ml-1 inline size-5" /> {aiTexts.write.open}
              </Button>
            )}
            {topic !== '' && free.length > 1 && (
              <Button look="plain" onClick={addAll.run} disabled={addAll.busy}>
                {t.all(Math.min(max - picked.length, total))}
              </Button>
            )}
          </div>
          {creating && (
            <NewHere
              // Lo escrito para esta actividad queda en el banco de su curso
              courseId={courseId}
              games={games}
              onSaved={(question) => {
                setCreating(false);
                setRound((n) => n + 1);
                onChange([...picked, question]);
              }}
              onClose={() => setCreating(false)}
            />
          )}
          {drafts > 0 && (
            <p className="bg-soft flex flex-wrap items-center gap-x-4 rounded-xl px-4 py-1.5">
              {t.drafts(drafts)}
              {edits && (
                <button
                  type="button"
                  disabled={publish.busy}
                  onClick={publish.run}
                  className="text-brand-ink min-h-11 font-semibold underline"
                >
                  {t.publish}
                </button>
              )}
            </p>
          )}
          {(publish.message ?? addAll.message) && (
            <Notice>{publish.message ?? addAll.message}</Notice>
          )}
          {writing && bank !== null && (
            <WriteQuestions
              bank={bank}
              without={games ? without : [...without, ...playable]}
              onClose={() => setWriting(false)}
              onSaved={(saved) => {
                setWriting(false);
                setRound((n) => n + 1);
                // Un borrador no se puede usar todavía: sale en el aviso, con el botón de publicarlo
                onChange([...picked, ...saved.filter((q) => q.published !== false)].slice(0, max));
              }}
            />
          )}
          {problem && <Notice>{problem}</Notice>}
          {found === null && !problem && <p role="status">{texts.loading}</p>}
          {found?.length === 0 && (
            <p className="text-muted">{query ? texts.bank.noResults : t.empty}</p>
          )}
          <ul className="divide-line max-h-72 divide-y overflow-y-auto">
            {free.map((q, i) => (
              <li key={q.id} className="flex items-center">
                <button
                  type="button"
                  aria-label={`${t.add}: ${plain(q.stem)}`}
                  onClick={() => onChange([...picked, { id: q.id, kind: q.kind, stem: q.stem }])}
                  className="hover:bg-soft flex min-h-14 min-w-0 flex-1 items-center gap-3 px-2 py-2 text-left"
                >
                  <Plus aria-hidden="true" className="text-brand-ink size-5 shrink-0" />
                  {q.figure && <Thumb url={q.figure} />}
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 break-words">
                      <WithFormulas text={q.stem} />
                    </span>
                    <span className="text-muted text-[0.9375rem]">
                      {[kinds[q.kind]?.name, q.path ?? q.topic, texts.bank.level(q.level)]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className={`${icon} hover:bg-soft`}
                  aria-label={texts.look.openOne(plain(q.stem))}
                  onClick={() => setLooking({ list: free.map((x) => x.id), at: i })}
                >
                  <Eye aria-hidden="true" className="size-5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {looking && (
        <LookQuestion
          id={looking.list[looking.at] ?? null}
          at={looking.at}
          total={looking.list.length}
          published
          onGo={(at) => setLooking({ ...looking, at })}
          onEdit={
            edits && writes
              ? (question) => {
                  setLooking(null);
                  setEditing({ id: question.id, course: question.course_id });
                }
              : undefined
          }
          onClose={() => setLooking(null)}
        />
      )}
      {editing && (
        <NewHere
          courseId={editing.course}
          id={editing.id}
          onSaved={(saved) => {
            setEditing(null);
            setRound((n) => n + 1);
            onChange(picked.map((q) => (q.id === saved.id ? { ...q, stem: saved.stem } : q)));
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </fieldset>
  );
}
