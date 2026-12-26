import { Paperclip, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import { fromLocal, toLocal } from '../dates';
import { type FileInfo, files, scanned } from '../files';
import type { QuizSettings, TaskSettings } from '../grades/api';
import { emptyQuiz, emptyTask, QuizFields, TaskFields } from '../grades/ItemFields';
import { asApiError } from '../http';
import { type AnySettings, isShared } from '../participation/api';
import { SharedFields, startShared, toSend } from '../participation/SharedFields';
import { toScene } from '../questions/board/lookOnly';
import { QuestionPicker } from '../questions/QuestionPicker';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useSubmit } from '../ui/useSubmit';
import {
  courses,
  type Draft,
  type DraftItem,
  type ItemInput,
  type ItemType,
  type Page,
  type Rule,
} from './api';
import { PracticeFields } from './PracticeFields';
import { SlidesField, startSlides } from './SlidesField';
import { size, texts } from './texts';

const t = texts.item;

const defaultRule: Rule = {
  visible: true,
  required: true,
  completion: 'VIEW',
  opens_at: null,
  closes_at: null,
  after: null,
};

/** Sube un archivo y espera a que el antivirus lo revise. */
function Upload({
  kind,
  onUploaded,
}: {
  kind: 'document' | 'audio';
  onUploaded: (file: FileInfo) => void;
}) {
  const [state, setState] = useState<'idle' | 'uploading' | 'scanning'>('idle');
  const [error, setError] = useState<string | null>(null);

  const send = async (file: File) => {
    setError(null);
    setState('uploading');
    try {
      const stored = await files.upload(file, kind);
      setState('scanning');
      const status = stored.status === 'PENDING' ? await scanned(stored.id) : stored.status;
      if (status === 'INFECTED') setError(t.infected);
      else onUploaded({ ...stored, status });
    } catch (e) {
      setError(asApiError(e).fields.file ?? asApiError(e).message);
    }
    setState('idle');
  };

  return (
    <div className="grid gap-2">
      <Field
        label={kind === 'audio' ? texts.types.AUDIO[0] : t.file}
        hint={
          state === 'uploading'
            ? t.uploading
            : state === 'scanning'
              ? t.scanning
              : texts.types[kind === 'audio' ? 'AUDIO' : 'DOCUMENT'][1]
        }
        type="file"
        accept={kind === 'audio' ? 'audio/*' : '.pdf,.docx,.xlsx,.pptx,.jpg,.jpeg,.png,.webp,.txt'}
        disabled={state !== 'idle'}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void send(file);
        }}
        error={error ?? undefined}
        className="py-2.5"
      />
    </div>
  );
}

function FileRow({ file, onRemove }: { file: FileInfo; onRemove?: () => void }) {
  return (
    <li className="bg-soft flex items-center justify-between gap-3 rounded-xl px-4 py-2">
      <span className="flex min-w-0 items-center gap-2">
        <Paperclip aria-hidden="true" className="size-4 shrink-0" />
        <span className="truncate">{file.name}</span>
        <span className="text-muted shrink-0">{size(file.size)}</span>
      </span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`${texts.remove} ${file.name}`}
          className="grid size-11 place-items-center rounded-full hover:bg-surface"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      )}
    </li>
  );
}

export function ItemForm({
  course,
  sectionId,
  type,
  item,
  kinder = false,
  onSaved,
  onClose,
}: {
  course: Draft;
  sectionId: string;
  type: ItemType;
  item: DraftItem | null;
  /** Lo que un niño no hace, como escribir o subir archivos, no se pregunta. */
  kinder?: boolean;
  onSaved: (draft: Draft) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(
    item?.title ?? (type === 'CERTIFICATE' ? texts.types.CERTIFICATE[0] : ''),
  );
  const [text, setText] = useState(item?.text ?? '');
  const [url, setUrl] = useState(item?.url ?? '');
  const [file, setFile] = useState<FileInfo | null>(item?.file ?? null);
  const [folder, setFolder] = useState<FileInfo[]>(item?.files ?? []);
  const [pages, setPages] = useState<Page[]>(
    item?.pages.length ? item.pages : [{ title: '', body: '' }],
  );
  const [slides, setSlides] = useState(() => startSlides(item?.slides));
  const [chosen, setChosen] = useState(item?.questions ?? []);
  const [quiz, setQuiz] = useState<QuizSettings>(
    type === 'QUIZ' && item?.graded ? (item.graded as QuizSettings) : emptyQuiz,
  );
  const [task, setTask] = useState<TaskSettings>(
    type === 'TASK' && item?.graded ? (item.graded as TaskSettings) : emptyTask,
  );
  const [shared, setShared] = useState<AnySettings | null>(() =>
    isShared(type) ? startShared(type, item?.shared) : null,
  );
  const [rule, setRule] = useState<Rule>(
    // No a todos les es posible asistir a una clase: contarla para el avance es decisión del docente
    item?.rule ?? { ...defaultRule, required: type !== 'LIVE' },
  );
  const [practice, setPractice] = useState({
    topic: item?.practice?.topic_id ?? '',
    level: item?.practice?.level ?? null,
  });
  const counts = type !== 'LABEL' && type !== 'CERTIFICATE';
  // Se da por terminado al entregar, no al abrirlo
  const solved =
    type === 'ACTIVITY' ||
    type === 'QUIZ' ||
    type === 'TASK' ||
    type === 'PRACTICE' ||
    isShared(type);
  const others = course.sections
    .flatMap((s) => s.items)
    .filter((i) => i.id !== item?.id && i.type !== 'LABEL' && i.type !== 'CERTIFICATE');

  const form = useSubmit(async () => {
    const input: ItemInput = { section_id: item?.section_id ?? sectionId, type, title, rule };
    if (type === 'LABEL' || type === 'TEXT') input.text = text;
    if (type === 'LINK') input.url = url.trim();
    if ((type === 'DOCUMENT' || type === 'AUDIO') && file) input.file_id = file.id;
    if (type === 'QUIZ')
      input.graded = { ...quiz, minutes: quiz.minutes === '' ? null : quiz.minutes };
    if (type === 'TASK') input.graded = task;
    if (isShared(type) && shared) input.shared = toSend(type, shared);
    if (type === 'PRACTICE') {
      input.topic_id = practice.topic;
      if (practice.level) input.level = practice.level;
    }
    if (type === 'FOLDER') input.file_ids = folder.map((f) => f.id);
    if (type === 'BOOK') input.pages = pages;
    if (type === 'SLIDES')
      input.slides = slides.map((s) => ({ ...toScene(s.scene), text: s.text.trim() || null }));
    if (type === 'ACTIVITY') input.question_ids = chosen.map((q) => q.id);
    onSaved(await (item ? courses.updateItem(item.id, input) : courses.addItem(course.id, input)));
  });

  // Que el primer error quede a la vista en una ventana larga
  useEffect(() => {
    document.querySelector('dialog [aria-invalid="true"]')?.scrollIntoView({ block: 'center' });
  }, [form.fields]);

  return (
    <Dialog
      title={item ? item.title : t.newTitle(texts.types[type][0])}
      onClose={onClose}
      wide={['ACTIVITY', 'SLIDES', 'VIDEO', 'SURVEY', 'CHOICE'].includes(type)}
    >
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.title}
          value={title}
          maxLength={160}
          onChange={(e) => setTitle(e.target.value)}
          error={form.fields.title}
          autoFocus
        />

        {(type === 'LABEL' || type === 'TEXT') && (
          <label className="grid gap-1">
            <span className="font-semibold">{t.text}</span>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={type === 'TEXT' ? 12 : 5}
              maxLength={20000}
              aria-invalid={form.fields.text ? true : undefined}
              className={`bg-surface rounded-xl border px-4 py-3 ${form.fields.text ? 'border-bad' : 'border-muted'}`}
            />
            <span className="text-muted">{t.textHint}</span>
            {form.fields.text && <span className="text-bad font-semibold">{form.fields.text}</span>}
          </label>
        )}

        {type === 'LINK' && (
          <Field
            label={t.url}
            hint={t.urlHint}
            type="url"
            inputMode="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            error={form.fields.url}
          />
        )}

        {(type === 'DOCUMENT' || type === 'AUDIO') && (
          <div className="grid gap-2">
            {file && (
              <ul>
                <FileRow file={file} />
              </ul>
            )}
            <Upload kind={type === 'AUDIO' ? 'audio' : 'document'} onUploaded={setFile} />
            {form.fields.file_id && <p className="text-bad font-semibold">{form.fields.file_id}</p>}
          </div>
        )}

        {type === 'FOLDER' && (
          <div className="grid gap-2">
            <p className="font-semibold">{t.files}</p>
            {folder.length > 0 && (
              <ul className="grid gap-2">
                {folder.map((f) => (
                  <FileRow
                    key={f.id}
                    file={f}
                    onRemove={() => setFolder(folder.filter((x) => x.id !== f.id))}
                  />
                ))}
              </ul>
            )}
            <Upload kind="document" onUploaded={(f) => setFolder((current) => [...current, f])} />
            {form.fields.file_ids && (
              <p className="text-bad font-semibold">{form.fields.file_ids}</p>
            )}
          </div>
        )}

        {type === 'BOOK' && (
          <fieldset className="grid gap-4">
            <legend className="mb-2 font-semibold">{t.pages}</legend>
            {pages.map((page, i) => (
              <div key={i} className="border-line grid gap-3 rounded-xl border p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{t.page(i + 1)}</span>
                  {pages.length > 1 && (
                    <Button look="plain" onClick={() => setPages(pages.filter((_, j) => j !== i))}>
                      {t.removePage}
                    </Button>
                  )}
                </div>
                <Field
                  label={t.pageTitle}
                  value={page.title}
                  maxLength={160}
                  onChange={(e) =>
                    setPages(pages.map((p, j) => (j === i ? { ...p, title: e.target.value } : p)))
                  }
                  error={form.fields[`pages.${String(i)}.title`]}
                />
                <label className="grid gap-1">
                  <span className="font-semibold">{t.pageBody}</span>
                  <textarea
                    value={page.body}
                    rows={6}
                    maxLength={20000}
                    onChange={(e) =>
                      setPages(pages.map((p, j) => (j === i ? { ...p, body: e.target.value } : p)))
                    }
                    className="border-muted bg-surface rounded-xl border px-4 py-3"
                  />
                </label>
              </div>
            ))}
            {form.fields.pages && <p className="text-bad font-semibold">{form.fields.pages}</p>}
            {pages.length < 40 && (
              <Button
                look="plain"
                className="justify-self-start"
                onClick={() => setPages([...pages, { title: '', body: '' }])}
              >
                {t.addPage}
              </Button>
            )}
          </fieldset>
        )}

        {type === 'SLIDES' && (
          <SlidesField value={slides} onChange={setSlides} errors={form.fields} />
        )}

        {type === 'ACTIVITY' && (
          <QuestionPicker
            courseId={course.id}
            picked={chosen}
            onChange={setChosen}
            error={form.fields.question_ids}
          />
        )}

        {type === 'PRACTICE' && (
          <PracticeFields
            courseId={course.id}
            value={practice}
            onChange={setPractice}
            errors={form.fields}
          />
        )}
        {type === 'CERTIFICATE' && <p className="text-muted">{texts.certificate}</p>}

        {type === 'QUIZ' && (
          <QuizFields courseId={course.id} value={quiz} onChange={setQuiz} errors={form.fields} />
        )}
        {type === 'TASK' && (
          <TaskFields value={task} onChange={setTask} errors={form.fields} kinder={kinder} />
        )}

        {isShared(type) && shared && (
          <SharedFields
            type={type}
            courseId={course.id}
            kinder={kinder}
            value={shared}
            onChange={setShared}
            errors={form.fields}
          />
        )}

        <details
          className="border-line rounded-xl border p-4"
          open={item !== null && (!rule.visible || rule.opens_at !== null || rule.after !== null)}
        >
          <summary className="min-h-11 cursor-pointer font-semibold">{t.rules}</summary>
          <div className="mt-3 grid gap-4">
            <Check
              checked={rule.visible}
              onChange={(e) => setRule({ ...rule, visible: e.target.checked })}
            >
              {t.visible}
            </Check>
            {counts && (
              <>
                <Check
                  checked={rule.required}
                  onChange={(e) => setRule({ ...rule, required: e.target.checked })}
                >
                  {t.required}
                </Check>
                {!solved && (
                  <Select
                    label={t.completion}
                    options={t.completions}
                    value={rule.completion}
                    onChange={(e) =>
                      setRule({ ...rule, completion: e.target.value as Rule['completion'] })
                    }
                  />
                )}
              </>
            )}
            <Field
              label={t.opensAt}
              type="datetime-local"
              value={toLocal(rule.opens_at)}
              onChange={(e) => setRule({ ...rule, opens_at: fromLocal(e.target.value) })}
              error={form.fields['rule.opens_at']}
            />
            {type !== 'TASK' && (
              <Field
                label={t.closesAt}
                type="datetime-local"
                value={toLocal(rule.closes_at)}
                onChange={(e) => setRule({ ...rule, closes_at: fromLocal(e.target.value) })}
                error={form.fields['rule.closes_at']}
              />
            )}
            <Select
              label={t.after}
              options={{
                '': t.nothingBefore,
                ...Object.fromEntries(others.map((o) => [o.id, o.title])),
              }}
              value={rule.after ?? ''}
              onChange={(e) => setRule({ ...rule, after: e.target.value || null })}
              error={form.fields['rule.after']}
            />
          </div>
        </details>

        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {texts.save}
          </Button>
          <Button look="plain" onClick={onClose}>
            {texts.cancel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
