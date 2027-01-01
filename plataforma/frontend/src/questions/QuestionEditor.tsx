import { useSay } from '../template';
import { ArrowLeft, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { Button } from '../ui/Button';
import { Cancel } from '../ui/Cancel';
import { Check } from '../ui/Check';
import { More } from '../ui/More';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { TextEditor } from '../ui/TextEditor';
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
import { categoryOptions } from './categories';
import { HowToButton } from '../institution/HowTo';
import { kindGuides } from './kindGuides';
import { kinds } from './kinds';
import type { AnyKind } from './kinds/define';
import { ImageField, Library } from './ImageField';
import { emphasized } from './advice';
import { LivePreview } from './LivePreview';
import { newSeed, Preview } from './Preview';
import { texts } from './texts';
import { TopicForm } from './TopicForm';

const t = texts.editor;

/** Abre una pregunta guardada, o una nueva del tipo elegido. */
export function QuestionEditor({
  bank,
  id,
  kind,
  topic,
  inside = false,
  onBank,
  onDone,
  onOther,
}: {
  bank: Bank;
  id: string | null;
  kind: string | null;
  /** El tema de la anterior, o el que se está mirando: una nueva empieza en él. */
  topic?: string | undefined;
  /** En una ventana, para usarla ahí mismo: su título ya dice de qué tipo es. */
  inside?: boolean;
  onBank: (bank: Bank) => void;
  /** Con el tema y la pregunta, si se guardó. */
  onDone: (topic?: string, saved?: Question) => void;
  /** Elegir otro tipo: solo en una nueva. */
  onOther: () => void;
}) {
  const [question, error] = useLoad(
    (signal) => (id === null ? Promise.resolve(null) : questions.get(id, signal)),
    id ?? '',
  );
  const code = question?.kind ?? kind;
  if (id !== null && question === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;
  if (code === null || kinds[code] === undefined) return null;
  return (
    <EditorForm
      bank={bank}
      question={question}
      code={code}
      startIn={topic}
      inside={inside}
      onBank={onBank}
      onDone={onDone}
      onOther={onOther}
    />
  );
}

function EditorForm({
  bank,
  question,
  code,
  startIn,
  inside,
  onBank,
  onDone,
  onOther,
}: {
  bank: Bank;
  question: Question | null;
  code: string;
  startIn: string | undefined;
  inside: boolean;
  onBank: (bank: Bank) => void;
  onDone: (topic?: string, saved?: Question) => void;
  /** Elegir otro tipo: solo en una nueva. */
  onOther: () => void;
}) {
  const say = useSay();
  const kind = kinds[code] as AnyKind;
  const guide = kindGuides[code];
  const [topic, setTopic] = useState(
    question?.topic_id ??
      (bank.topics.length === 1 ? bank.topics[0] : bank.topics.find((x) => x.id === startIn))?.id ??
      '',
  );
  const [level, setLevel] = useState<Level | null>(question?.level ?? null);
  const [examOnly, setExamOnly] = useState(question?.exam_only ?? false);
  // Una nueva empieza por un ejemplo: se ve de qué se trata, y se cambia o se borra
  const start = question ?? kind.sample;
  const [stem, setStem] = useState(start.stem);
  const [story, setStory] = useState(question?.case ?? '');
  const [figures, setFigures] = useState<Figure[]>(question?.figures ?? []);
  const [hint, setHint] = useState(start.hint);
  const [explanation, setExplanation] = useState(start.explanation);
  const [content, setContent] = useState<unknown>(start.content);
  const [addingTopic, setAddingTopic] = useState(false);
  /** Dónde poner la marca de la figura que se está eligiendo. */
  const [placing, setPlacing] = useState<((mark: string) => void) | null>(null);
  const [seen] = useState(newSeed);
  const [preview, setPreview] = useState<{
    prompt: Prompt;
    board: Board | undefined;
    seed: number;
  } | null>(null);
  // Lo que propuso una plantilla se puede cambiar por lo de otra; lo que escribió el docente, no
  const [proposed, setProposed] = useState(question === null ? kind.sample.stem : '');
  const [said, setSaid] = useState(
    question === null
      ? { hint: kind.sample.hint, explanation: kind.sample.explanation }
      : { hint: '', explanation: '' },
  );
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
  const now = JSON.stringify([input, topic, level, examOnly]);
  const [opened] = useState(now);
  const isSample =
    question === null &&
    stem === kind.sample.stem &&
    hint === kind.sample.hint &&
    explanation === kind.sample.explanation &&
    JSON.stringify(content) === JSON.stringify(kind.sample.content);
  const isBlank =
    question === null &&
    [stem, hint, explanation].every((text) => text.trim() === '') &&
    JSON.stringify(content) === JSON.stringify(kind.empty);
  const fill = (from: Pick<Question, 'stem' | 'hint' | 'explanation' | 'content'>) => {
    setStem(from.stem);
    setHint(from.hint);
    setExplanation(from.explanation);
    setContent(from.content);
  };
  const { variables: letters } = content as { variables?: unknown };
  const variables = Array.isArray(letters)
    ? letters.map((v: { name?: string }) => v.name ?? '').filter((name) => name !== '')
    : [];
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
      topic_id: topic || null,
      level,
      exam_only: examOnly,
      publish: action.current === 'publish',
    };
    const saved = await (question
      ? questions.update(question.id, body)
      : questions.create(bank.id, body));
    onDone(topic, saved);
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
        onClick={question === null ? onOther : () => onDone()}
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {question === null ? t.other : t.back}
      </button>
      <header className="grid gap-2">
        {(!inside || guide) && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {!inside && (
              <h2 className="flex min-w-0 items-center gap-3 text-3xl font-bold">
                <kind.icon aria-hidden="true" className="text-brand-ink size-8 shrink-0" />
                {question ? t.edit(kind.name) : kind.name}
              </h2>
            )}
            {guide && <HowToButton guide={guide} name={kind.name} />}
          </div>
        )}
        {question === null && <p className="text-lg">{say(kind.detail)}</p>}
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
      </header>

      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,27rem)]">
        <form id="pregunta" onSubmit={saving.onSubmit} className="grid gap-6" noValidate>
          {isSample && (
            <div className="bg-soft flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
              <p>
                <b>{t.isExample}</b> {t.changeIt}
              </p>
              <Button
                look="plain"
                onClick={() => fill({ stem: '', hint: '', explanation: '', content: kind.empty })}
              >
                {t.clear}
              </Button>
            </div>
          )}
          {isBlank && (
            <Button look="plain" className="justify-self-start" onClick={() => fill(kind.sample)}>
              {t.example}
            </Button>
          )}
          <fieldset
            disabled={readOnly}
            className="border-line bg-surface grid gap-6 rounded-2xl border p-4 sm:p-6"
          >
            <TextEditor
              size="question"
              label={t.stem}
              hint={kind.stemHint}
              rows={3}
              maxLength={4000}
              value={stem}
              onChange={setStem}
              disabled={readOnly}
              variables={variables}
              onFigure={figures.length < 4 ? (put) => setPlacing(() => put) : undefined}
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
              onStem={(next, about) => {
                if (about) {
                  if (hint.trim() === '' || hint === said.hint) setHint(about.hint);
                  if (explanation.trim() === '' || explanation === said.explanation)
                    setExplanation(about.explanation);
                  setSaid(about);
                }
                if (stem.trim() !== '' && stem !== proposed) return;
                setStem(next);
                setProposed(next);
              }}
            />
            {!kind.byTeacher && !kind.Play && (
              <TextEditor
                size="question"
                label={t.hint}
                hint={t.hintHint}
                rows={2}
                maxLength={1000}
                value={hint}
                onChange={setHint}
                disabled={readOnly}
                variables={variables}
                error={fields.hint}
              />
            )}
            <TextEditor
              size="question"
              media
              label={t.explanation}
              hint={t.explanationHint}
              rows={3}
              maxLength={4000}
              value={explanation}
              onChange={setExplanation}
              disabled={readOnly}
              variables={variables}
              error={fields.explanation}
            />
          </fieldset>
          <fieldset
            disabled={readOnly}
            className="border-line bg-surface grid gap-5 rounded-2xl border p-4 sm:p-6"
          >
            <legend className="sr-only">{t.save}</legend>
            <h3 className="text-xl font-bold">{t.save}</h3>
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <div className="grid content-start gap-2">
                <Select
                  label={t.topic}
                  hint={t.topicHint}
                  options={{
                    '': t.noTopic,
                    ...categoryOptions(bank.topics, { counts: false }),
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
            </div>
            {/* El nivel solo le sirve a quien usa la práctica por niveles o los retos */}
            <More used={level !== null || examOnly} wrong={fields.level !== undefined}>
              <div className="grid gap-1">
                <Select
                  label={t.level}
                  options={{ '': t.noLevel, ...texts.levels }}
                  value={level === null ? '' : String(level)}
                  onChange={(e) =>
                    setLevel(e.target.value === '' ? null : (Number(e.target.value) as Level))
                  }
                  error={fields.level}
                />
                <p className="text-muted">{t.levelHint}</p>
              </div>
              {practicable && (
                <Check checked={examOnly} onChange={(e) => setExamOnly(e.target.checked)}>
                  <span className="block font-semibold">{t.examOnly}</span>
                  <span className="text-muted block">{t.examOnlyHint}</span>
                </Check>
              )}
            </More>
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
                {inside ? t.saveHere : published ? t.publishChanges : t.publish}
              </Button>
            )}
            {!readOnly && <Cancel onClose={() => onDone()} dirty={now !== opened} />}
            <Button
              type="submit"
              look="plain"
              disabled={saving.busy}
              onClick={() => (action.current = 'preview')}
            >
              {t.preview}
            </Button>
            {/* En borrador no se puede usar: aquí se escribe para usarla ya */}
            {!readOnly && !inside && (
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
        <div className="xl:sticky xl:top-24">
          <LivePreview input={input} seed={seen} />
        </div>
      </div>

      {placing &&
        createPortal(
          <Library
            onPick={(image) => {
              setFigures([...figures, { image }]);
              placing(`[[figura ${String(figures.length + 1)}]]`);
              setPlacing(null);
            }}
            onClose={() => setPlacing(null)}
          />,
          document.body,
        )}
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
