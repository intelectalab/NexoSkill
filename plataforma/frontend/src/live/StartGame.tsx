import { Radio } from 'lucide-react';
import { type ClipboardEvent, useContext, useEffect, useState } from 'react';

import { asApiError } from '../http';
import { HowToButton } from '../institution/HowTo';
import { toolGuides } from '../institution/itemGuides';
import { allows, Permissions } from '../permissions';
import { fromWord } from '../questions/import/fromWord';
import { navigate } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Cancel } from '../ui/Cancel';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { finds } from '../ui/finds';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Checked, live, pathOf, type Sources } from './api';
import { texts } from './texts';

const t = texts.start;
const SECONDS = [10, 20, 30, 60, 90, 120];
const COUNTS = [5, 10, 15, 20, 30];
const MOST = 30;
/** Con más, se busca escribiendo. */
const MANY = 8;

/** El docente abre una partida desde su curso: suelta, o la de una actividad de un módulo. */
export function StartButton({ course, item }: { course: string; item?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look={item ? 'main' : 'plain'} onClick={() => setOpen(true)}>
        <span className="inline-flex items-center gap-2">
          <Radio aria-hidden="true" className="size-5" />
          {item ? texts.item.open : texts.name}
        </span>
      </Button>
      {open && <Start course={course} {...(item && { item })} onClose={() => setOpen(false)} />}
    </>
  );
}

function Start({ course, item, onClose }: { course: string; item?: string; onClose: () => void }) {
  const say = useSay();
  const writes = allows(useContext(Permissions), 'bank.edit');
  const [sources, error] = useLoad((signal) => live.sources(course, signal), course);
  return (
    <Dialog title={texts.name} onClose={onClose}>
      <div className="grid gap-5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="text-muted">{say(t.detail)}</p>
          <HowToButton guide={toolGuides.liveGame} name={texts.name} />
        </div>
        <Loaded value={sources} error={error}>
          {(shown) => (
            <>
              {!item && shown.open.length > 0 && (
                <section className="grid gap-2">
                  <h3 className="font-bold">{t.going}</h3>
                  <ul className="grid gap-2">
                    {shown.open.map((game) => (
                      <li key={game.id} className="flex items-center justify-between gap-3">
                        <span className="min-w-0 break-words">
                          {game.title}{' '}
                          <span className="text-muted tabular-nums">· {game.code}</span>
                        </span>
                        <Button onClick={() => navigate(pathOf(course, game.id))}>
                          {t.resume}
                          <span className="sr-only">: {game.title}</span>
                        </Button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {shown.quizzes.length + shown.topics.length === 0 && !writes ? (
                <p>{t.none}</p>
              ) : (
                <Form
                  course={course}
                  {...(item && { item })}
                  sources={shown}
                  writes={writes}
                  onClose={onClose}
                />
              )}
            </>
          )}
        </Loaded>
      </div>
    </Dialog>
  );
}

function Form({
  course,
  item,
  sources: { quizzes, topics },
  writes,
  onClose,
}: {
  course: string;
  item?: string;
  sources: Sources;
  writes: boolean;
  onClose: () => void;
}) {
  const say = useSay();
  const nothing = quizzes.length + topics.length === 0;
  /** «quiz:id» o «topic:id» */
  const [from, setFrom] = useState<string[]>([]);
  // Sin otra fuente, el cuadro ya está abierto
  const [here, setHere] = useState(nothing);
  const [text, setText] = useState('');
  const [read, setRead] = useState<{ of: string; result: Checked | null; problem: string | null }>({
    of: '',
    result: null,
    problem: null,
  });
  const [count, setCount] = useState(10);
  const [seconds, setSeconds] = useState(20);

  const written = here && text.trim() !== '';
  useEffect(() => {
    if (!written) return;
    const controller = new AbortController();
    // Cuando deja de escribir un momento
    const timer = setTimeout(() => {
      live.check(course, text, controller.signal).then(
        (result) => setRead({ of: text, result, problem: null }),
        (e: unknown) => {
          if (controller.signal.aborted) return;
          const problem = asApiError(e);
          setRead({ of: text, result: null, problem: problem.fields.written ?? problem.message });
        },
      );
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [course, text, written]);

  const chosen = quizzes.filter((q) => from.includes(`quiz:${q.id}`));
  const marked = topics.filter((x) => from.includes(`topic:${x.id}`));
  // Una categoría ya trae las que están dentro de ella: no se cuentan dos veces
  const apart = marked.filter((x) => !marked.some((o) => x.path.startsWith(`${o.path} › `)));
  /** Un cuestionario solo va entero, en su orden. */
  const whole = chosen.length === 1 && marked.length === 0;
  const checked = written ? read.result : null;
  const own = Math.min(MOST, checked?.ready ?? 0);
  const usable = [...chosen, ...apart].reduce((sum, x) => sum + x.questions, 0);
  const total =
    chosen.reduce((sum, q) => sum + q.all, 0) +
    apart.reduce((sum, x) => sum + x.questions, 0) +
    (checked ? checked.ready + checked.problems.length : 0);
  const entering = Math.min(MOST, own + (whole ? usable : Math.min(count, usable)));
  const waiting = written && read.of !== text;

  const form = useSubmit(async () => {
    const { id: game } = await live.start(course, {
      quizzes: chosen.map((q) => q.id),
      topics: marked.map((x) => x.id),
      ...(written && { written: text }),
      ...(item && { item }),
      count,
      seconds,
    });
    navigate(pathOf(course, game));
  });
  const toggle = (key: string) =>
    setFrom((now) => (now.includes(key) ? now.filter((x) => x !== key) : [...now, key]));

  return (
    <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
      {form.message && <Notice>{form.message}</Notice>}
      <div role="group" aria-label={t.from} className="grid gap-4">
        <p className="font-semibold">{t.from}</p>
        <Options
          title={t.quizzes}
          list={quizzes.map((q) => ({ key: `quiz:${q.id}`, name: q.title, n: q.questions }))}
          marked={from}
          onToggle={toggle}
        />
        <Options
          title={t.topics}
          list={topics.map((x) => ({ key: `topic:${x.id}`, name: x.path, n: x.questions }))}
          marked={from}
          onToggle={toggle}
        />
        {writes && (
          <div className="grid gap-3">
            {!nothing && (
              <Check checked={here} onChange={(e) => setHere(e.target.checked)}>
                <b>{t.here}</b>
              </Check>
            )}
            {here && (
              <Writing
                text={text}
                onText={setText}
                result={read.of === text ? checked : null}
                problem={(written && read.of === text && read.problem) || form.fields.written}
              />
            )}
          </div>
        )}
        <p className="text-muted">{t.kinds}</p>
        {Object.entries(form.fields).map(
          ([field, problem]) =>
            /^(quizzes|topics)/.test(field) && (
              <p key={field} className="text-bad">
                {problem}
              </p>
            ),
        )}
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        {!whole && from.length > 0 && (
          <Select
            label={t.count}
            value={count}
            error={form.fields.count}
            onChange={(e) => setCount(Number(e.target.value))}
            options={Object.fromEntries(COUNTS.map((n) => [String(n), String(n)]))}
          />
        )}
        <Select
          label={t.seconds}
          value={seconds}
          error={form.fields.seconds}
          onChange={(e) => setSeconds(Number(e.target.value))}
          options={Object.fromEntries(SECONDS.map((n) => [String(n), t.each(n)]))}
        />
      </div>
      <p role="status" className="font-semibold empty:hidden">
        {entering > 0 && t.some(entering, total)}
      </p>
      {chosen.length > 0 && (
        <p className="bg-warn-soft text-warn rounded-xl px-4 py-3">{say(t.shows)}</p>
      )}
      <div className="flex flex-wrap items-start gap-3">
        <Button
          type="submit"
          disabled={form.busy || waiting || entering === 0}
          reason={!waiting && entering === 0 && t.pick}
        >
          {t.open}
        </Button>
        <Cancel onClose={onClose}>{t.cancel}</Cancel>
      </div>
    </form>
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
  list: { key: string; name: string; n: number }[];
  marked: string[];
  onToggle: (key: string) => void;
}) {
  const [search, setSearch] = useState('');
  if (list.length === 0) return null;
  // Lo marcado sigue a la vista aunque se busque otra cosa
  const shown = list.filter((x) => marked.includes(x.key) || finds(x.name, search));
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
          <Check key={x.key} checked={marked.includes(x.key)} onChange={() => onToggle(x.key)}>
            <span className="break-words">{t.option(x.name, x.n)}</span>
          </Check>
        ))}
        {shown.length === 0 && <p className="text-muted py-2">{t.nothing}</p>}
      </div>
    </fieldset>
  );
}

/** Las de hoy, con la misma forma que en un Word: a mano o pegadas de golpe. */
function Writing({
  text,
  onText,
  result,
  problem,
}: {
  text: string;
  onText: (next: string) => void;
  result: Checked | null;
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
    <div className="grid gap-3">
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
      <div role="status" className="grid gap-3 empty:hidden">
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
    </div>
  );
}
