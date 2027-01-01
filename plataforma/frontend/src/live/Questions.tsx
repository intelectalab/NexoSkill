import { type ClipboardEvent, useContext, useEffect, useState } from 'react';

import { asApiError } from '../http';
import { allows, Permissions } from '../permissions';
import { fromWord } from '../questions/import/fromWord';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { finds } from '../ui/finds';
import { More } from '../ui/More';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { type Added, type Checked, live, type Picks, type Sources } from './api';
import { blankCard, isBlank, lacks, QuestionCards } from './QuestionCards';
import { texts } from './texts';

const t = texts.start;
const COUNTS = [5, 10, 15, 20, 30];
export const MOST = 30;
/** Con más, se busca escribiendo. */
const MANY = 8;

export const noPicks: Picks = {
  quizzes: [],
  topics: [],
  count: 10,
  here: false,
  cards: [blankCard()],
  text: '',
};

const filled = (p: Picks) => (p.here ? p.cards.filter((c) => !isBlank(c)) : []);

/** Lo que viaja: sin las que quedaron vacías. */
export function toAdd(p: Picks): Added {
  const cards = filled(p);
  return {
    quizzes: p.quizzes,
    topics: p.topics,
    count: p.count,
    ...(cards.length > 0 && { cards }),
    ...(p.here && p.text.trim() !== '' && { written: p.text }),
  };
}

/** Cuántas entran con lo elegido, y qué les falta a las escritas. Las escritas las revisa el servidor cuando se deja de escribir. */
export function usePicked(course: string, { quizzes, topics }: Sources, picks: Picks) {
  const { written, cards = [] } = toAdd(picks);
  const complete = cards.filter((c) => lacks(c) === null);
  const asked =
    written === undefined && complete.length === 0
      ? null
      : JSON.stringify({ ...(written && { written }), cards: complete });
  const [read, setRead] = useState<{ of: string; result: Checked | null; problem: string | null }>({
    of: '',
    result: null,
    problem: null,
  });
  useEffect(() => {
    if (asked === null) return;
    const controller = new AbortController();
    // Cuando deja de escribir un momento
    const timer = setTimeout(() => {
      const body = JSON.parse(asked) as Pick<Added, 'written' | 'cards'>;
      live.check(course, body, controller.signal).then(
        (result) => setRead({ of: asked, result, problem: null }),
        (e: unknown) => {
          if (controller.signal.aborted) return;
          const problem = asApiError(e);
          setRead({
            of: asked,
            result: null,
            problem: Object.values(problem.fields)[0] ?? problem.message,
          });
        },
      );
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [course, asked]);

  const chosen = quizzes.filter((q) => picks.quizzes.includes(q.id));
  const marked = topics.filter((x) => picks.topics.includes(x.id));
  // Una categoría ya trae las que están dentro de ella: no se cuentan dos veces
  const apart = marked.filter((x) => !marked.some((o) => x.path.startsWith(`${o.path} › `)));
  /** Un cuestionario solo va entero, en su orden. */
  const whole = chosen.length === 1 && marked.length === 0;
  const checked = asked === null ? null : read.result;
  const own = Math.min(MOST, checked?.ready ?? 0);
  const usable = [...chosen, ...apart].reduce((sum, x) => sum + x.questions, 0);
  return {
    whole,
    entering: Math.min(MOST, own + (whole ? usable : Math.min(picks.count, usable))),
    total:
      chosen.reduce((sum, q) => sum + q.all, 0) +
      apart.reduce((sum, x) => sum + x.questions, 0) +
      (checked ? checked.ready + checked.problems.length : 0) +
      (cards.length - complete.length),
    waiting: asked !== null && read.of !== asked,
    result: asked !== null && read.of === asked ? read.result : null,
    problem: asked !== null && read.of === asked ? read.problem : null,
  };
}

/** De dónde salen las preguntas: cuestionarios, categorías o escritas ahí mismo. */
export function QuestionSource({
  sources: { quizzes, topics },
  picks,
  onChange,
  picked,
  errors,
  prefix = '',
}: {
  sources: Sources;
  picks: Picks;
  onChange: (next: Picks) => void;
  picked: ReturnType<typeof usePicked>;
  errors: Record<string, string>;
  /** Cómo empiezan sus campos en lo que responde el servidor. */
  prefix?: string;
}) {
  const writes = allows(useContext(Permissions), 'bank.edit');
  const nothing = quizzes.length + topics.length === 0;
  const toggle = (list: 'quizzes' | 'topics', id: string) =>
    onChange({
      ...picks,
      [list]: picks[list].includes(id) ? picks[list].filter((x) => x !== id) : [...picks[list], id],
    });
  if (nothing && !writes) return <p>{t.none}</p>;
  return (
    <div role="group" aria-label={t.from} className="grid gap-4">
      <p className="font-semibold">{t.from}</p>
      <Options
        title={t.quizzes}
        list={quizzes.map((q) => ({ id: q.id, name: q.title, n: q.questions }))}
        marked={picks.quizzes}
        onToggle={(id) => toggle('quizzes', id)}
      />
      <Options
        title={t.topics}
        list={topics.map((x) => ({ id: x.id, name: x.path, n: x.questions }))}
        marked={picks.topics}
        onToggle={(id) => toggle('topics', id)}
      />
      {writes && (
        <div className="grid gap-3">
          {/* Sin otra fuente, el formulario ya está abierto */}
          {!nothing && (
            <Check
              checked={picks.here}
              onChange={(e) => onChange({ ...picks, here: e.target.checked })}
            >
              <b>{t.here}</b>
            </Check>
          )}
          {(picks.here || nothing) && (
            <>
              <QuestionCards
                cards={picks.cards}
                onChange={(cards) => onChange({ ...picks, here: true, cards })}
                errors={(n) => errors[`${prefix}cards.${String(n)}`]}
              />
              <More
                title={t.write.fold}
                used={picks.text !== ''}
                wrong={errors[`${prefix}written`] !== undefined}
              >
                <Pasting
                  text={picks.text}
                  onText={(text) => onChange({ ...picks, here: true, text })}
                  problem={errors[`${prefix}written`]}
                />
              </More>
              <Reading picked={picked} />
            </>
          )}
        </div>
      )}
      <p className="text-muted">{t.kinds}</p>
      {Object.entries(errors).map(
        ([field, problem]) =>
          field.startsWith(prefix) &&
          /^(quizzes|topics)/.test(field.slice(prefix.length)) && (
            <p key={field} className="text-bad">
              {problem}
            </p>
          ),
      )}
      {!picked.whole && picks.quizzes.length + picks.topics.length > 0 && (
        <Select
          label={t.count}
          value={picks.count}
          error={errors[`${prefix}count`]}
          onChange={(e) => onChange({ ...picks, count: Number(e.target.value) })}
          options={Object.fromEntries(COUNTS.map((n) => [String(n), String(n)]))}
        />
      )}
    </div>
  );
}

/** Un grupo de fuentes para marcar una o varias. */
function Options({
  title,
  list,
  marked,
  onToggle,
}: {
  title: string;
  list: { id: string; name: string; n: number }[];
  marked: string[];
  onToggle: (id: string) => void;
}) {
  const [search, setSearch] = useState('');
  if (list.length === 0) return null;
  // Lo marcado sigue a la vista aunque se busque otra cosa
  const shown = list.filter((x) => marked.includes(x.id) || finds(x.name, search));
  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="text-muted font-semibold">{title}</legend>
      {list.length > MANY && (
        <Field
          label={`${t.find}: ${title}`}
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}
      <div className="border-line grid max-h-64 gap-1 overflow-y-auto rounded-xl border px-3 py-1">
        {shown.map((x) => (
          <Check key={x.id} checked={marked.includes(x.id)} onChange={() => onToggle(x.id)}>
            <span className="break-words">{t.option(x.name, x.n)}</span>
          </Check>
        ))}
        {shown.length === 0 && <p className="text-muted py-2">{t.nothing}</p>}
      </div>
    </fieldset>
  );
}

/** Para quien ya las tiene escritas, con la misma forma que en un Word. */
function Pasting({
  text,
  onText,
  problem,
}: {
  text: string;
  onText: (next: string) => void;
  problem: string | undefined;
}) {
  const w = t.write;
  const paste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    // De Word llegan sin asterisco: la correcta es la que estaba en negrita
    const pasted = fromWord(e.clipboardData.getData('text/html'));
    if (pasted === null) return;
    e.preventDefault();
    const area = e.currentTarget;
    onText(text.slice(0, area.selectionStart) + pasted + text.slice(area.selectionEnd));
  };
  return (
    <TextArea
      label={w.label}
      hint={w.hint}
      placeholder={w.example}
      rows={9}
      maxLength={60000}
      spellCheck={false}
      value={text}
      onChange={(e) => onText(e.target.value)}
      onPaste={paste}
      error={problem}
      className="min-w-0 resize-y"
    />
  );
}

/** Cuántas de las escritas entran, y qué les falta a las demás. */
function Reading({ picked: { result, problem } }: { picked: ReturnType<typeof usePicked> }) {
  const w = t.write;
  return (
    <div role="status" className="grid gap-3 empty:hidden">
      {problem && <p className="text-bad">{problem}</p>}
      {result && result.ready > 0 && (
        <p>
          {w.ready(result.ready)} <span className="text-muted">{w.kept}</span>
        </p>
      )}
      {result && result.problems.length > 0 && (
        <div className="bg-warn-soft grid gap-2 rounded-xl px-4 py-3">
          <p className="font-semibold">{w.wrong}</p>
          <ul className="grid gap-2">
            {result.problems.map((p, i) => (
              <li key={i} className="break-words">
                <b>
                  {p.line !== null && `${w.line(p.line)}: `}
                  {p.name}
                </b>{' '}
                {p.message}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
