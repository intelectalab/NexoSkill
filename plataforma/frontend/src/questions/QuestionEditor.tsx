import { ArrowLeft, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import {
  type Bank,
  type Board,
  type Figure,
  type Level,
  type Prompt,
  type Question,
  type QuestionInput,
  questions,
} from './api';
import { kinds } from './kinds';
import type { AnyKind } from './kinds/define';
import { ImageField } from './ImageField';
import { emphasized } from './advice';
import { newSeed, Preview } from './Preview';
import { texts } from './texts';
import { TopicForm } from './TopicForm';

const t = texts.editor;

/** Abre una pregunta guardada, o una nueva del tipo elegido. */
export function QuestionEditor({
  bank,
  id,
  kind,
  onBank,
  onDone,
}: {
  bank: Bank;
  id: string | null;
  kind: string | null;
  onBank: (bank: Bank) => void;
  onDone: () => void;
}) {
  const [question, error] = useLoad(
    (signal) => (id === null ? Promise.resolve(null) : questions.get(id, signal)),
    id ?? '',
  );
  const code = question?.kind ?? kind;
  if (id !== null && question === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;
  if (code === null || kinds[code] === undefined) return null;
  return <EditorForm bank={bank} question={question} code={code} onBank={onBank} onDone={onDone} />;
}

function EditorForm({
  bank,
  question,
  code,
  onBank,
  onDone,
}: {
  bank: Bank;
  question: Question | null;
  code: string;
  onBank: (bank: Bank) => void;
  onDone: () => void;
}) {
  const kind = kinds[code] as AnyKind;
  const [topic, setTopic] = useState(
    question?.topic_id ?? (bank.topics.length === 1 ? (bank.topics[0]?.id ?? '') : ''),
  );
  const [level, setLevel] = useState<Level>(question?.level ?? 1);
  const [examOnly, setExamOnly] = useState(question?.exam_only ?? false);
  const [stem, setStem] = useState(question?.stem ?? '');
  const [story, setStory] = useState(question?.case ?? '');
  const [figures, setFigures] = useState<Figure[]>(question?.figures ?? []);
  const [hint, setHint] = useState(question?.hint ?? '');
  const [explanation, setExplanation] = useState(question?.explanation ?? '');
  const [content, setContent] = useState<unknown>(question?.content ?? kind.empty);
  const [addingTopic, setAddingTopic] = useState(false);
  const [preview, setPreview] = useState<{
    prompt: Prompt;
    board: Board | undefined;
    seed: number;
  } | null>(null);
  // Lo que propuso una plantilla se puede cambiar por lo de otra; lo que escribió el docente, no
  const [proposed, setProposed] = useState('');
  // Qué botón envió el formulario. No se pinta: no hace falta que sea estado
  const action = useRef<'publish' | 'draft' | 'preview'>('publish');

  const input: QuestionInput = {
    kind: code,
    stem,
    hint,
    explanation,
    content,
    case: story,
    figures,
    unexplained: question?.explanation === '',
  };
  const stronger = code === 'single' || code === 'multi' ? emphasized(stem) : null;
  const saving = useSubmit(async () => {
    if (action.current === 'preview') {
      const seed = newSeed();
      const { prompt, board } = await questions.preview(input, seed);
      setPreview({ prompt, board, seed });
      return;
    }
    const body = {
      ...input,
      topic_id: topic,
      level,
      exam_only: examOnly,
      publish: action.current === 'publish',
    };
    await (question ? questions.update(question.id, body) : questions.create(bank.id, body));
    onDone();
  });
  const fields = saving.fields;
  const errors = Object.fromEntries(
    Object.entries(fields)
      .filter(([name]) => name.startsWith('content.'))
      .map(([name, message]) => [name.slice('content.'.length), message]),
  );
  const readOnly = question !== null && !question.can_change;
  // Estos nunca salen en «Practicar»: no hay nada que reservar
  const practicable = !kind.byTeacher && !kind.Play;
  const published = question?.status === 'PUBLISHED';

  // Que el primer error quede a la vista
  useEffect(() => {
    document
      .querySelector('#pregunta [aria-invalid="true"]')
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [fields]);

  return (
    <section className="grid gap-6">
      <button
        type="button"
        onClick={onDone}
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {t.back}
      </button>
      <header className="grid gap-2">
        <h2 className="flex items-center gap-3 text-3xl font-bold">
          <kind.icon aria-hidden="true" className="text-brand-ink size-8 shrink-0" />
          {question ? t.edit(kind.name) : t.create(kind.name)}
        </h2>
        <p className="text-muted">
          {readOnly
            ? t.readOnly
            : published
              ? t.published
              : t.where[bank.course_id === null ? 'general' : 'course']}
        </p>
        {question !== null && question.used_in.length > 0 && (
          <p className="text-muted">{t.usedIn(question.used_in.join(', '))}</p>
        )}
        {question === null && (
          <Button
            look="plain"
            className="justify-self-start"
            onClick={() => {
              setStem(kind.sample.stem);
              setHint(kind.sample.hint);
              setExplanation(kind.sample.explanation);
              setContent(kind.sample.content);
            }}
          >
            {t.example}
          </Button>
        )}
      </header>

      <form id="pregunta" onSubmit={saving.onSubmit} className="grid gap-6" noValidate>
        <fieldset
          disabled={readOnly}
          className="border-line bg-surface grid gap-6 rounded-2xl border p-4 sm:p-6"
        >
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <div className="grid content-start gap-2">
              <Select
                label={t.topic}
                options={{
                  '': t.chooseTopic,
                  ...Object.fromEntries(bank.topics.map((x) => [x.id, `${x.unit} · ${x.title}`])),
                }}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                error={fields.topic_id}
              />
              <button
                type="button"
                onClick={() => setAddingTopic(true)}
                className="text-brand-ink flex min-h-11 items-center gap-1 justify-self-start font-semibold"
              >
                <Plus aria-hidden="true" className="size-5" /> {t.newTopic}
              </button>
            </div>
            <Select
              label={t.level}
              options={Object.fromEntries(Object.entries(texts.levels))}
              value={String(level)}
              onChange={(e) => setLevel(Number(e.target.value) as Level)}
              error={fields.level}
            />
          </div>
          <TextArea
            label={t.stem}
            hint={kind.stemHint ?? t.stemHint}
            rows={3}
            maxLength={4000}
            value={stem}
            onChange={(e) => setStem(e.target.value)}
            error={fields.stem}
          />
          {stronger && !readOnly && (
            <p className="text-muted -mt-4 flex flex-wrap items-center gap-x-3">
              <button
                type="button"
                onClick={() => setStem(stronger.text)}
                className="text-brand-ink min-h-11 font-semibold underline"
              >
                {t.bold(stronger.word)}
              </button>
              {t.boldHint}
            </p>
          )}
          <details
            className="border-line rounded-xl border px-4"
            open={story !== '' || figures.length > 0 || undefined}
          >
            <summary className="cursor-pointer py-3 font-semibold">{t.extras}</summary>
            <div className="grid gap-5 pt-2 pb-4">
              <TextArea
                label={t.case}
                hint={t.caseHint}
                rows={4}
                maxLength={4000}
                value={story}
                onChange={(e) => setStory(e.target.value)}
                error={fields.case}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                {[...figures, ...(figures.length < 4 ? [null] : [])].map((figure, i) => (
                  <ImageField
                    key={i}
                    label={t.figure(i + 1)}
                    optional
                    value={figure?.image ?? null}
                    error={fields[`figures.${String(i)}.image`] ?? fields[`figures.${String(i)}`]}
                    onChange={(image) =>
                      setFigures(
                        image === null
                          ? figures.filter((_, j) => j !== i)
                          : [...figures.slice(0, i), { image }, ...figures.slice(i + 1)],
                      )
                    }
                  />
                ))}
              </div>
              <p className="text-muted">{t.figureHint}</p>
            </div>
          </details>
          <kind.Form
            value={content}
            onChange={setContent}
            errors={errors}
            onStem={(next) => {
              if (stem.trim() !== '' && stem !== proposed) return;
              setStem(next);
              setProposed(next);
            }}
          />
          {!kind.byTeacher && !kind.Play && (
            <TextArea
              label={t.hint}
              hint={t.hintHint}
              rows={2}
              maxLength={1000}
              value={hint}
              onChange={(e) => setHint(e.target.value)}
              error={fields.hint}
            />
          )}
          <TextArea
            label={t.explanation}
            hint={t.explanationHint}
            rows={3}
            maxLength={4000}
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            error={fields.explanation}
          />
          {practicable && (
            <Check checked={examOnly} onChange={(e) => setExamOnly(e.target.checked)}>
              <span className="block font-semibold">{t.examOnly}</span>
              <span className="text-muted block">{t.examOnlyHint}</span>
            </Check>
          )}
        </fieldset>
        {saving.message && <Notice>{saving.message}</Notice>}
        {Object.keys(fields).length > 0 && <Notice>{t.problems}</Notice>}
        <div className="flex flex-wrap gap-3">
          {!readOnly && (
            <Button
              type="submit"
              disabled={saving.busy}
              onClick={() => (action.current = 'publish')}
            >
              {published ? t.publishChanges : t.publish}
            </Button>
          )}
          <Button
            type="submit"
            look="plain"
            disabled={saving.busy}
            onClick={() => (action.current = 'preview')}
          >
            {t.preview}
          </Button>
          {!readOnly && (
            <Button
              type="submit"
              look="plain"
              disabled={saving.busy}
              onClick={() => (action.current = 'draft')}
            >
              {t.draft}
            </Button>
          )}
        </div>
      </form>

      {preview && <Preview {...preview} input={input} onClose={() => setPreview(null)} />}
      {addingTopic && (
        <TopicForm
          bank={bank}
          topic={null}
          onSaved={(next, topicId) => {
            onBank(next);
            setTopic(topicId);
            setAddingTopic(false);
          }}
          onClose={() => setAddingTopic(false)}
        />
      )}
    </section>
  );
}
