import { useState } from 'react';

import { asApiError } from '../../http';
import { moved } from '../../questions/kinds/rows';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { TextEditor } from '../../ui/TextEditor';
import { courses, type Page } from '../api';
import { texts } from '../texts';
import { Drop } from './Uploads';

const t = texts.item;
export const MAX_CHAPTERS = 40;

/** Los capítulos en una lista, y el editor del que se eligió. */
export function BookField({
  courseId,
  pages,
  onChange,
  errors,
}: {
  courseId: string;
  pages: Page[];
  onChange: (change: (now: Page[]) => Page[]) => void;
  errors: Record<string, string>;
}) {
  const [at, setAt] = useState(0);
  const [read, setRead] = useState<{ busy: boolean; problem: string | null; note: string | null }>({
    busy: false,
    problem: null,
    note: null,
  });
  // Al guardar con un problema, abre el primer capítulo que lo tiene
  const bad = Object.keys(errors).flatMap((name) => /^pages\.(\d+)/.exec(name)?.[1] ?? []);
  const first = bad[0] === undefined ? null : Number(bad[0]);
  const [seen, setSeen] = useState(first);
  if (first !== seen) {
    setSeen(first);
    if (first !== null) setAt(first);
  }
  const index = Math.min(at, pages.length - 1);
  const page = pages[index];
  if (!page) return null;
  const set = (next: Partial<Page>) =>
    onChange((now) => now.map((p, i) => (i === index ? { ...p, ...next } : p)));

  const bring = async (file: File) => {
    setRead({ busy: true, problem: null, note: null });
    try {
      const { chapters, images } = await courses.readWord(courseId, file);
      // Los que ya tenían algo escrito se quedan; los del Word van detrás
      const written = pages.filter((p) => p.title.trim() !== '' || p.body.trim() !== '');
      const next = [...written, ...chapters].slice(0, MAX_CHAPTERS);
      onChange(() => next);
      setAt(Math.min(written.length, next.length - 1));
      setRead({
        busy: false,
        problem:
          written.length + chapters.length > MAX_CHAPTERS ? t.tooManyChapters(MAX_CHAPTERS) : null,
        note: t.broughtChapters(chapters.length, images),
      });
    } catch (e) {
      const problem = asApiError(e);
      setRead({ busy: false, problem: problem.fields.file ?? problem.message, note: null });
    }
  };

  const small = 'min-h-11 px-3';
  return (
    <div className="grid gap-4">
      <Drop
        label={t.dropWord}
        hint={t.dropWordHint}
        accept=".docx"
        busy={read.busy ? t.reading : null}
        error={read.problem}
        onFiles={([file]) => file && void bring(file)}
      />
      <p role="status" className={read.note ? 'text-ok font-semibold' : 'sr-only'}>
        {read.note}
      </p>
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-semibold">{t.pages}</legend>
        {errors.pages && <p className="text-bad font-semibold">{errors.pages}</p>}
        <ol className="grid gap-1.5">
          {pages.map((p, i) => (
            <li key={i}>
              <button
                type="button"
                aria-current={i === index ? 'true' : undefined}
                onClick={() => setAt(i)}
                className={`flex min-h-11 w-full items-center gap-3 rounded-xl border px-4 py-2 text-left ${i === index ? 'border-brand-ink bg-brand-tint font-semibold' : 'border-line hover:bg-soft'} ${bad.includes(String(i)) ? 'border-bad' : ''}`}
              >
                <span className="text-muted tabular-nums">{i + 1}</span>
                <span className="min-w-0 break-words">{p.title || t.untitled}</span>
              </button>
            </li>
          ))}
        </ol>
        {pages.length < MAX_CHAPTERS && (
          <Button
            look="plain"
            className="justify-self-start"
            onClick={() => {
              onChange((now) => [...now, { title: '', body: '' }]);
              setAt(pages.length);
            }}
          >
            {t.addPage}
          </Button>
        )}
      </fieldset>
      <section
        key={index}
        aria-label={t.page(index + 1)}
        className="border-line grid gap-4 rounded-2xl border p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">{t.page(index + 1)}</h2>
          <div className="flex flex-wrap gap-2">
            <Button
              look="plain"
              className={small}
              aria-label={t.up(t.page(index + 1))}
              disabled={index === 0}
              onClick={() => {
                onChange((now) => moved(now, index, index - 1));
                setAt(index - 1);
              }}
            >
              ↑
            </Button>
            <Button
              look="plain"
              className={small}
              aria-label={t.down(t.page(index + 1))}
              disabled={index === pages.length - 1}
              onClick={() => {
                onChange((now) => moved(now, index, index + 1));
                setAt(index + 1);
              }}
            >
              ↓
            </Button>
            {pages.length > 1 && (
              <Button
                look="plain"
                className={small}
                onClick={() => {
                  onChange((now) => now.filter((_, i) => i !== index));
                  setAt(Math.max(0, index - 1));
                }}
              >
                {t.removePage}
              </Button>
            )}
          </div>
        </div>
        <Field
          label={t.pageTitle}
          value={page.title}
          maxLength={160}
          onChange={(e) => set({ title: e.target.value })}
          error={errors[`pages.${String(index)}.title`]}
        />
        <TextEditor
          size="full"
          label={t.pageBody}
          rows={12}
          maxLength={20000}
          value={page.body}
          onChange={(body) => set({ body })}
          error={errors[`pages.${String(index)}.body`]}
        />
      </section>
    </div>
  );
}
