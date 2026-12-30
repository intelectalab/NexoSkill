import { X } from 'lucide-react';
import { useId, useState } from 'react';

import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { WithFormulas } from '../ui/RichText';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { aiCourses, type RawQuestion, type ReviewItem } from './coursesApi';
import { courseTexts } from './courseTexts';

const t = courseTexts.review;

/** Lo que la IA escribió para este curso y nadie leyó. No está en el curso: entra al aprobarlo. */
export function CourseReview({
  courseId,
  visible,
  open,
  onOpen: setOpen,
  onAdded,
  onShow,
}: {
  courseId: string;
  visible: boolean;
  open: boolean;
  onOpen: (open: boolean) => void;
  /** Algo entró al curso. */
  onAdded: () => void;
  /** Null: no puede mostrarlo. */
  onShow: (() => void) | null;
}) {
  const [items, , setItems] = useLoad((signal) => aiCourses.waiting(courseId, signal), courseId);
  /** Ya se leyó algo en esta visita. */
  const [read, setRead] = useState(false);
  if (items === null) return null;
  return (
    <>
      {items.length > 0 && (
        <section className="bg-warn-soft flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
          <div>
            <h2 className="text-lg font-bold">{t.waiting(items.length)}</h2>
            <p>{t.hidden}</p>
          </div>
          <Button onClick={() => setOpen(true)}>{t.go}</Button>
        </section>
      )}
      {open && items.length > 0 && (
        <Review
          items={items}
          onClose={() => setOpen(false)}
          onGone={(id, added) => {
            setRead(true);
            setItems(items.filter((i) => i.id !== id));
            if (added) onAdded();
          }}
        />
      )}
      {open && read && items.length === 0 && (
        <Dialog title={t.all} onClose={() => setOpen(false)}>
          <div className="grid gap-5">
            <p>{visible ? t.shown : t.draft}</p>
            <div className="flex flex-wrap gap-3">
              {!visible && onShow && (
                <Button
                  onClick={() => {
                    setOpen(false);
                    onShow();
                  }}
                >
                  {t.show}
                </Button>
              )}
              <Button look="plain" onClick={() => setOpen(false)}>
                {visible ? courseTexts.close : courseTexts.later}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}

function Review({
  items,
  onClose,
  onGone,
}: {
  items: ReviewItem[];
  onClose: () => void;
  onGone: (id: string, added: boolean) => void;
}) {
  const [at, setAt] = useState(0);
  const item = items[at] ?? items[0];
  if (!item) return null;
  return (
    <Dialog title={t.title} size="full" onClose={onClose}>
      <p className="text-muted -mt-2 mb-4" role="status">
        {t.left(item.section, items.length)}
      </p>
      <One
        key={item.id}
        item={item}
        onGone={onGone}
        onNext={items.length > 1 ? () => setAt((items.indexOf(item) + 1) % items.length) : null}
      />
    </Dialog>
  );
}

function One({
  item,
  onGone,
  onNext,
}: {
  item: ReviewItem;
  onGone: (id: string, added: boolean) => void;
  onNext: (() => void) | null;
}) {
  const [now, setNow] = useState<ReviewItem>(() =>
    item.kind === 'LESSON'
      ? item
      : { ...item, questions: item.questions.map((q, at) => ({ ...q, at })) },
  );
  const form = useSubmit(async () => {
    await aiCourses.approve(now);
    onGone(item.id, true);
  });
  const drop = useSubmit(async () => {
    await aiCourses.discard(item.id);
    onGone(item.id, false);
  });
  const busy = form.busy || drop.busy;
  const change = (at: number, next: RawQuestion | null) => {
    if (now.kind !== 'QUIZ') return;
    form.clear();
    setNow({
      ...now,
      questions: now.questions.flatMap((q, i) => (i !== at ? [q] : next === null ? [] : [next])),
    });
  };
  return (
    <form onSubmit={form.onSubmit} noValidate className="grid gap-5">
      {(form.message ?? drop.message) && <Notice>{form.message ?? drop.message}</Notice>}
      <Field
        label={t.itemTitle}
        value={now.title}
        maxLength={160}
        error={form.fields.title}
        onChange={(e) => setNow({ ...now, title: e.target.value })}
      />
      {now.kind === 'LESSON' ? (
        <TextEditor
          label={t.text}
          size="full"
          rows={13}
          value={now.text}
          error={form.fields.text}
          onChange={(text) => setNow({ ...now, text })}
        />
      ) : (
        <>
          <p>{t.check}</p>
          {!now.checked && <p className="bg-warn-soft rounded-xl px-4 py-3">{t.unchecked}</p>}
          {now.questions.length === 0 && <p>{t.noQuestions}</p>}
          <ol className="grid gap-4">
            {now.questions.map((q, i) => (
              <li key={q.at}>
                <Question
                  number={i + 1}
                  question={q}
                  error={form.fields[`questions.${String(i)}`]}
                  onChange={(next) => change(i, next)}
                />
              </li>
            ))}
          </ol>
          {form.fields.questions && <Notice>{form.fields.questions}</Notice>}
        </>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
          disabled={busy || (now.kind === 'QUIZ' && now.questions.length === 0)}
        >
          {t.approve}
        </Button>
        <Button look="plain" disabled={busy} onClick={drop.run}>
          {t.discard}
        </Button>
        {onNext && (
          <Button look="plain" disabled={busy} onClick={onNext}>
            {t.next}
          </Button>
        )}
      </div>
    </form>
  );
}

function Question({
  number,
  question: q,
  error,
  onChange,
}: {
  number: number;
  question: RawQuestion;
  error: string | undefined;
  onChange: (next: RawQuestion | null) => void;
}) {
  const id = useId();
  // Con una fórmula, su campo la muestra dibujada y no su código
  const [drawn] = useState(() =>
    q.kind === 'tf' ? [] : q.options.map((o) => o.text.includes('\\(')),
  );
  const pick = 'grid size-11 shrink-0 cursor-pointer place-items-center';
  return (
    <fieldset className="border-line grid min-w-0 gap-4 rounded-xl border p-4">
      <legend className="sr-only">{`${String(number)}. ${t.kinds[q.kind]}`}</legend>
      <div className="-mt-1 flex items-center justify-between gap-3">
        <strong aria-hidden="true">{`${String(number)}. ${t.kinds[q.kind]}`}</strong>
        <button
          type="button"
          aria-label={t.removeQuestion(number)}
          title={t.removeQuestion(number)}
          onClick={() => onChange(null)}
          className="text-muted hover:bg-soft hover:text-ink grid size-11 place-items-center rounded-full"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      {q.doubt && (
        <p className="bg-warn-soft rounded-lg px-3 py-2">
          <strong>{t.doubt}.</strong> <WithFormulas text={q.doubt} />
        </p>
      )}
      {error && <Notice>{error}</Notice>}
      <TextEditor
        label={t.question}
        rows={2}
        value={q.kind === 'tf' ? q.statement : q.stem}
        onChange={(text) =>
          onChange(q.kind === 'tf' ? { ...q, statement: text } : { ...q, stem: text })
        }
      />
      {q.kind === 'tf' ? (
        <div className="flex flex-wrap gap-x-6">
          {[true, false].map((value) => (
            <label key={String(value)} className="flex min-h-11 cursor-pointer items-center gap-2">
              <input
                type="radio"
                name={id}
                className="accent-brand size-5"
                checked={q.value === value}
                onChange={() => onChange({ ...q, value })}
              />
              {value ? t.yes : t.no}
            </label>
          ))}
        </div>
      ) : (
        <div className="grid gap-2">
          <p className="text-muted">{q.kind === 'multi' ? t.several : t.one}</p>
          {q.options.map((option, i) => {
            const set = (changes: Partial<typeof option>) =>
              q.options.map((o, j) => (j === i ? { ...o, ...changes } : o));
            return (
              <div key={i} className="flex items-start gap-1">
                <label className={pick}>
                  <input
                    type={q.kind === 'multi' ? 'checkbox' : 'radio'}
                    name={id}
                    aria-label={t.right(i + 1)}
                    className="accent-brand size-5"
                    checked={option.correct}
                    onChange={(e) =>
                      onChange({
                        ...q,
                        options:
                          q.kind === 'multi'
                            ? set({ correct: e.target.checked })
                            : q.options.map((o, j) => ({ ...o, correct: j === i })),
                      })
                    }
                  />
                </label>
                <div className="min-w-0 flex-1">
                  {drawn[i] ? (
                    <TextEditor
                      label={t.option(i + 1)}
                      rows={1}
                      value={option.text}
                      onChange={(text) => onChange({ ...q, options: set({ text }) })}
                    />
                  ) : (
                    <input
                      aria-label={t.option(i + 1)}
                      value={option.text}
                      maxLength={1000}
                      onChange={(e) => onChange({ ...q, options: set({ text: e.target.value }) })}
                      className="border-muted bg-surface min-h-11 w-full rounded-xl border px-3"
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <TextEditor
        label={t.explanation}
        rows={2}
        value={q.explanation}
        onChange={(explanation) => onChange({ ...q, explanation })}
      />
    </fieldset>
  );
}
