import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { asApiError } from '../http';
import { removeAt, replaceAt } from '../questions/kinds/define';
import { moved } from '../questions/kinds/rows';
import { hrefOf } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { RichText } from '../ui/RichText';
import { Select } from '../ui/Select';
import { TextEditor } from '../ui/TextEditor';
import { Drop } from '../courses/form/Uploads';
import {
  type AskedQuestion,
  type Condition,
  readList,
  type SharedSettings,
  type SurveyKind,
  type SurveyQuestion,
} from './api';
import { Tag } from './common';
import { QuestionInput } from './QuestionInput';
import { numbers, range, withOptions } from './surveyFlow';
import { blankQuestion, copyOf, newId } from './surveyStarters';
import { texts } from './texts';

const s = texts.form.survey;
type Survey = SharedSettings['SURVEY'];

const MAX = 60;
/** Lo que se copió para llevarlo a otra encuesta. Dura mientras la pestaña siga abierta. */
const CLIP = 'nexo:pregunta-copiada';
const copied = (): SurveyQuestion | null => {
  try {
    return JSON.parse(sessionStorage.getItem(CLIP) ?? 'null') as SurveyQuestion | null;
  } catch {
    return null;
  }
};

/** Una pregunta sin identificadores todavía no se puede dibujar ni señalar: se le ponen al abrir el formulario. */
export const withIds = (survey: Survey): Survey => ({
  ...survey,
  questions: survey.questions.map((q) => ({
    ...q,
    id: q.id ?? newId(),
    options: q.options.map((o) => ({ ...o, id: o.id ?? newId() })),
    rows: (q.rows ?? []).map((o) => ({ ...o, id: o.id ?? newId() })),
  })),
});

/** De la que depende otra ya no está antes: la condición no se podría cumplir. */
const tidy = (questions: SurveyQuestion[]) =>
  questions.map((q, i) =>
    q.if && !questions.slice(0, i).some((x) => x.id === q.if?.question) ? { ...q, if: null } : q,
  );

export function SurveyFields({
  courseId,
  value,
  onChange,
  errors,
}: {
  courseId: string;
  value: Survey;
  onChange: (next: Survey) => void;
  errors: Record<string, string>;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [clip, setClip] = useState(copied);
  const [note, setNote] = useState<string | null>(null);
  const put = (questions: SurveyQuestion[]) => onChange({ ...value, questions: tidy(questions) });
  const add = (q: SurveyQuestion) => {
    put([...value.questions, q]);
    setOpen(q.id ?? null);
  };
  return (
    <>
      <TextEditor
        label={s.message}
        rows={3}
        maxLength={5000}
        value={value.text}
        onChange={(text) => onChange({ ...value, text })}
        error={errors['shared.text']}
      />
      <FromExcel
        courseId={courseId}
        onRead={(list) => {
          // Una pregunta en blanco, de las que trae el formulario al abrirse, se cambia por las del Excel
          const written = value.questions.filter((q) => q.text.trim() !== '');
          put([...written, ...list].slice(0, MAX));
          setOpen(null);
        }}
      />
      <section aria-label={s.questions} className="grid gap-3">
        {errors['shared.questions'] && (
          <p className="text-bad font-semibold" aria-invalid="true">
            {errors['shared.questions']}
          </p>
        )}
        <ol className="grid gap-3">
          {value.questions.map((q, i) => (
            <li key={q.id ?? i}>
              <Card
                q={q}
                at={i}
                earlier={value.questions.slice(0, i)}
                last={i === value.questions.length - 1}
                open={open === q.id}
                errors={errors}
                onOpen={(yes) => setOpen(yes ? (q.id ?? null) : null)}
                onChange={(next) => put(replaceAt(value.questions, i, next))}
                onMove={(to) => put(moved(value.questions, i, to))}
                onDuplicate={() => {
                  const twin = copyOf(q);
                  put([...value.questions.slice(0, i + 1), twin, ...value.questions.slice(i + 1)]);
                  setOpen(twin.id ?? null);
                }}
                onCopy={() => {
                  sessionStorage.setItem(CLIP, JSON.stringify(q));
                  setClip(q);
                  setNote(s.copiedNote);
                }}
                onRemove={
                  value.questions.length > 1 ? () => put(removeAt(value.questions, i)) : null
                }
              />
            </li>
          ))}
        </ol>
        <p role="status" className={note ? 'text-ok font-semibold' : 'sr-only'}>
          {note}
        </p>
      </section>
      {value.questions.length < MAX && (
        <section
          aria-label={s.add}
          className="border-line bg-surface grid gap-3 rounded-2xl border p-5"
        >
          <h2 className="text-lg font-bold">{s.add}</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {(Object.keys(s.kinds) as SurveyKind[]).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => add(blankQuestion(kind))}
                className="border-line hover:border-brand-ink min-h-14 rounded-xl border px-3 py-2 text-left font-semibold"
              >
                {s.kinds[kind]}
              </button>
            ))}
          </div>
          {clip && (
            <Button
              look="plain"
              className="justify-self-start"
              onClick={() => add({ ...copyOf(clip), if: null, hidden: false })}
            >
              {s.paste}
            </Button>
          )}
        </section>
      )}
    </>
  );
}

function FromExcel({
  courseId,
  onRead,
}: {
  courseId: string;
  onRead: (questions: SurveyQuestion[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const bring = async (file: File) => {
    setBusy(true);
    setProblem(null);
    setDone(null);
    try {
      const list = await readList<SurveyQuestion>('survey', courseId, file);
      onRead(withIds({ text: '', anonymous: true, questions: list }).questions);
      setDone(list.length);
    } catch (e) {
      const error = asApiError(e);
      setProblem(error.fields.file ?? error.message);
    }
    setBusy(false);
  };
  return (
    <details className="border-line rounded-xl border px-4 py-1">
      <summary className="min-h-11 cursor-pointer content-center font-semibold">{s.excel}</summary>
      <div className="grid justify-items-start gap-3 pb-4">
        <p className="text-muted">{s.excelHint}</p>
        <a
          href={hrefOf('/api/v1/survey-template')}
          className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
        >
          {s.template}
        </a>
        <div className="w-full">
          <Drop
            label={s.dropExcel}
            hint=".xlsx o .csv"
            accept=".xlsx,.csv"
            busy={busy ? texts.loading : null}
            error={problem}
            onFiles={([file]) => file && void bring(file)}
          />
        </div>
        <p role="status" className={done === null ? 'sr-only' : 'text-ok font-semibold'}>
          {done !== null && s.brought(done)}
        </p>
      </div>
    </details>
  );
}

const small = 'min-h-11 !px-3';

function Card({
  q,
  at,
  earlier,
  last,
  open,
  errors,
  onOpen,
  onChange,
  onMove,
  onDuplicate,
  onCopy,
  onRemove,
}: {
  q: SurveyQuestion;
  at: number;
  earlier: SurveyQuestion[];
  last: boolean;
  open: boolean;
  errors: Record<string, string>;
  onOpen: (open: boolean) => void;
  onChange: (next: SurveyQuestion) => void;
  onMove: (to: number) => void;
  onDuplicate: () => void;
  onCopy: () => void;
  onRemove: (() => void) | null;
}) {
  const base = `shared.questions.${String(at)}`;
  const wrong = Object.keys(errors).some((name) => name.startsWith(`${base}.`));
  // Con un problema se abre sola: el mensaje va junto a su campo
  const shown = open || wrong;
  const box = useRef<HTMLElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (open && !first.current) box.current?.scrollIntoView({ block: 'nearest' });
    first.current = false;
  }, [open]);
  return (
    <section
      ref={box}
      aria-label={s.question(at + 1)}
      className={`bg-surface grid scroll-m-4 gap-3 rounded-2xl border border-l-4 p-5 ${wrong ? 'border-bad' : 'border-line border-l-brand'} ${q.hidden ? 'opacity-70' : ''}`}
    >
      {q.page && at > 0 && <p className="text-muted text-[0.9375rem]">{s.newPage}</p>}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 gap-2 text-lg font-bold">
          <span className="tabular-nums">{at + 1}.</span>
          <div className="min-w-0">
            {q.text.trim() === '' ? s.untitled : <RichText text={q.text} />}
          </div>
        </div>
        <span className="flex flex-wrap gap-1.5">
          <Tag>
            {s.kinds[q.kind]}
            {q.required ? s.isRequired : ''}
          </Tag>
          {q.if && <Tag>{conditionText(q.if, earlier)}</Tag>}
          {q.hidden && <Tag warn>{s.isHidden}</Tag>}
        </span>
      </div>
      {shown ? (
        <Edit q={q} base={base} earlier={earlier} errors={errors} onChange={onChange} />
      ) : (
        <div inert className="[&_[role=group]>div:first-child]:sr-only">
          <QuestionInput
            q={q as AskedQuestion}
            value={undefined}
            onChange={() => undefined}
            room={null}
          />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          look="plain"
          className={small}
          aria-expanded={shown}
          onClick={() => onOpen(!shown)}
          disabled={wrong}
        >
          {shown ? s.done : s.edit}
        </Button>
        <Button look="plain" className={small} onClick={onDuplicate}>
          {s.duplicate}
        </Button>
        <Button
          look="plain"
          className={small}
          aria-label={s.up(at + 1)}
          disabled={at === 0}
          onClick={() => onMove(at - 1)}
        >
          ↑
        </Button>
        <Button
          look="plain"
          className={small}
          aria-label={s.down(at + 1)}
          disabled={last}
          onClick={() => onMove(at + 1)}
        >
          ↓
        </Button>
        <Button
          look="plain"
          className={small}
          onClick={() => onChange({ ...q, hidden: !q.hidden })}
        >
          {q.hidden ? s.show : s.hide}
        </Button>
        <Button look="plain" className={small} onClick={onCopy}>
          {s.copy}
        </Button>
        {onRemove && (
          <Button look="plain" className={small} onClick={onRemove}>
            {s.remove}
          </Button>
        )}
      </div>
    </section>
  );
}

const plain = (text: string) => text.replace(/[*_`#]/g, '').slice(0, 60);

/** Lo que se puede elegir como respuesta de una anterior. */
const answersOf = (q: SurveyQuestion): Record<string, string> =>
  q.kind === 'YESNO'
    ? { YES: 'Sí', NO: 'No' }
    : Object.fromEntries(q.options.map((o, i) => [o.id ?? '', o.text || s.option(i + 1)]));

function conditionText({ question, op, value }: Condition, earlier: SurveyQuestion[]): string {
  const at = earlier.findIndex((q) => q.id === question);
  const on = earlier[at];
  if (!on) return s.conditionLost;
  return op === 'IS'
    ? s.onlyIf(at + 1, answersOf(on)[String(value)] ?? '')
    : s.onlyIfNumber(at + 1, op, Number(value), on.kind === 'STARS');
}

function Edit({
  q,
  base,
  earlier,
  errors,
  onChange,
}: {
  q: SurveyQuestion;
  base: string;
  earlier: SurveyQuestion[];
  errors: Record<string, string>;
  onChange: (next: SurveyQuestion) => void;
}) {
  const set = (next: Partial<SurveyQuestion>) => onChange({ ...q, ...next });
  return (
    <div className="grid gap-4">
      <TextEditor
        label={s.text}
        rows={2}
        maxLength={2000}
        autoFocus={q.text === ''}
        value={q.text}
        onChange={(text) => set({ text })}
        error={errors[`${base}.text`]}
      />
      <Select
        label={s.kind}
        options={s.kinds}
        value={q.kind}
        onChange={(e) => {
          const kind = e.target.value as SurveyKind;
          const fresh = blankQuestion(kind);
          set({
            kind,
            options: withOptions(kind) ? (q.options.length > 1 ? q.options : fresh.options) : [],
            rows: kind === 'TABLE' ? (q.rows?.length ? q.rows : (fresh.rows ?? [])) : [],
          });
        }}
      />
      {withOptions(q.kind) && (
        <Lines
          legend={s.options}
          label={s.option}
          add={s.addOption}
          min={2}
          max={10}
          maxLength={160}
          at={`${base}.options`}
          lines={q.options}
          errors={errors}
          onChange={(options) => set({ options })}
        />
      )}
      {q.kind === 'TABLE' && (
        <Lines
          legend={s.rows}
          label={s.row}
          add={s.addRow}
          min={1}
          max={12}
          maxLength={300}
          at={`${base}.rows`}
          lines={q.rows ?? []}
          errors={errors}
          onChange={(rows) => set({ rows })}
        />
      )}
      <When q={q} earlier={earlier} error={errors[`${base}.if`]} onChange={set} />
      <div>
        <Check checked={q.required} onChange={(e) => set({ required: e.target.checked })}>
          {s.required}
        </Check>
        {earlier.length > 0 && (
          <Check checked={q.page ?? false} onChange={(e) => set({ page: e.target.checked })}>
            {s.startsPage}
          </Check>
        )}
      </div>
    </div>
  );
}

function Lines({
  legend,
  label,
  add,
  min,
  max,
  maxLength,
  at,
  lines,
  errors,
  onChange,
}: {
  legend: string;
  label: (n: number) => string;
  add: string;
  min: number;
  max: number;
  maxLength: number;
  at: string;
  lines: { id?: string; text: string }[];
  errors: Record<string, string>;
  onChange: (next: { id?: string; text: string }[]) => void;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 font-semibold">{legend}</legend>
      {errors[at] && (
        <p className="text-bad font-semibold" aria-invalid="true">
          {errors[at]}
        </p>
      )}
      {lines.map((o, i) => (
        <Field
          key={o.id ?? i}
          label={label(i + 1)}
          maxLength={maxLength}
          value={o.text}
          onChange={(e) => onChange(replaceAt(lines, i, { ...o, text: e.target.value }))}
          error={errors[`${at}.${String(i)}.text`]}
          suffix={
            lines.length > min && (
              <button
                type="button"
                aria-label={s.removeLine(label(i + 1))}
                className="hover:bg-soft grid size-11 place-items-center rounded-full"
                onClick={() => onChange(removeAt(lines, i))}
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            )
          }
        />
      ))}
      {lines.length < max && (
        <Button
          look="plain"
          className="justify-self-start"
          onClick={() => onChange([...lines, { id: newId(), text: '' }])}
        >
          {add}
        </Button>
      )}
    </fieldset>
  );
}

/** Mostrarla solo según lo que respondió en una anterior. */
function When({
  q,
  earlier,
  error,
  onChange,
}: {
  q: SurveyQuestion;
  earlier: SurveyQuestion[];
  error: string | undefined;
  onChange: (next: Partial<SurveyQuestion>) => void;
}) {
  const usable = earlier.filter(
    (x) => numbers[x.kind] !== undefined || ['YESNO', 'ONE', 'MANY'].includes(x.kind),
  );
  if (usable.length === 0) return null;
  const on = usable.find((x) => x.id === q.if?.question);
  const span = on && numbers[on.kind];
  const start = (id: string): Condition | null => {
    const next = usable.find((x) => x.id === id);
    if (!next) return null;
    const steps = numbers[next.kind];
    return steps
      ? { question: id, op: 'MAX', value: Math.floor((steps[0] + steps[1]) / 2) }
      : { question: id, op: 'IS', value: Object.keys(answersOf(next))[0] ?? '' };
  };
  return (
    <div className="grid items-start gap-3 sm:grid-cols-2">
      <Select
        label={s.when}
        options={{
          '': s.always,
          ...Object.fromEntries(
            usable.map((x) => [
              x.id ?? '',
              s.accordingTo(earlier.indexOf(x) + 1, plain(x.text) || s.untitled),
            ]),
          ),
        }}
        value={on?.id ?? ''}
        onChange={(e) => onChange({ if: start(e.target.value) })}
        error={error}
      />
      {on && q.if && !span && (
        <Select
          label={s.isAnswer}
          options={answersOf(on)}
          value={String(q.if.value)}
          onChange={(e) => q.if && onChange({ if: { ...q.if, op: 'IS', value: e.target.value } })}
        />
      )}
      {on && q.if && span && (
        <div className="grid grid-cols-2 gap-3">
          <Select
            label={s.isAnswer}
            options={s.limits}
            value={q.if.op}
            onChange={(e) =>
              q.if && onChange({ if: { ...q.if, op: e.target.value as Condition['op'] } })
            }
          />
          <Select
            label={s.number}
            options={Object.fromEntries(range(span).map((n) => [n, String(n)]))}
            value={String(q.if.value)}
            onChange={(e) => q.if && onChange({ if: { ...q.if, value: Number(e.target.value) } })}
          />
        </div>
      )}
    </div>
  );
}

/** Quién respondió, si se puede cambiar y quién ve los resultados. Van con los ajustes, a la derecha. */
export function SurveySettings({
  value,
  onChange,
}: {
  value: Survey;
  onChange: (next: Survey) => void;
}) {
  const say = useSay();
  const reveals = value.questions.some((q) => !q.hidden && ['DATE', 'FILE'].includes(q.kind));
  return (
    <>
      <div className="grid gap-1">
        <Check
          checked={value.anonymous}
          onChange={(e) => onChange({ ...value, anonymous: e.target.checked })}
        >
          {s.anonymous}
        </Check>
        {value.anonymous && <p className="text-muted">{s.anonymousHint}</p>}
        {value.anonymous && reveals && <p className="text-warn font-semibold">{s.anonymousRisk}</p>}
      </div>
      {!value.anonymous && (
        <Select
          label={s.once}
          options={s.onceIs}
          value={value.change ? 'CHANGE' : 'ONCE'}
          onChange={(e) => onChange({ ...value, change: e.target.value === 'CHANGE' })}
        />
      )}
      <Select
        label={say(s.results)}
        options={s.resultsAre}
        value={value.results ?? 'NEVER'}
        onChange={(e) =>
          onChange({ ...value, results: e.target.value as NonNullable<Survey['results']> })
        }
      />
    </>
  );
}
