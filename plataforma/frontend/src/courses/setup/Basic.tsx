import { type DragEvent, useState } from 'react';

import { asApiError } from '../../http';
import { Quiet } from '../../participation/common';
import { Library } from '../../questions/ImageField';
import { DrawingPicker } from '../../questions/board/DrawingPicker';
import type { Image } from '../../questions/images';
import { useSay } from '../../template';
import { levelOfStudents, looksHere } from '../../theme/level';
import { Button } from '../../ui/Button';
import { Confirm } from '../../ui/Confirm';
import { Field } from '../../ui/Field';
import { Notice } from '../../ui/Notice';
import { Select } from '../../ui/Select';
import { Switch } from '../../ui/Switch';
import { TextArea } from '../../ui/TextArea';
import { TextEditor } from '../../ui/TextEditor';
import { courses } from '../api';
import { ArtCredit, CourseArt } from '../CourseArt';
import { texts as common } from '../texts';
import { drawingOf, worldColors, worldOf } from '../world';
import { CategoryField } from './CategoryField';
import type { Code } from './code';
import { CodeField } from './CodeField';
import { Pair } from './controls';
import { CoverEditor } from './CoverEditor';
import { texts } from './texts';
import type { StepProps, Values } from './values';
import { Outside } from './Outside';
import { Visible } from './Visible';

const t = texts.basic;

export function Basic({
  categories,
  code,
  ...step
}: StepProps & {
  /** Con la sugerencia puesta, si el curso todavía no tiene. */
  code: Code;
  /** Las de la institución. Null: todavía no llegan. */
  categories: string[] | null;
}) {
  const say = useSay();
  const { v, set, fields } = step;
  const kids = (v.level || levelOfStudents()) === 'KINDER';
  return (
    <>
      <div className="grid items-start gap-5 sm:grid-cols-[2fr_1fr]">
        <Field
          label={texts.start.name}
          value={v.title}
          maxLength={160}
          onChange={(e) => set({ title: e.target.value })}
          error={fields.title}
        />
        <CodeField
          code={code}
          asks={!step.course.short_name && !code.own}
          onWrite={(short_name) => set({ short_name })}
          error={fields.short_name}
        />
      </div>
      <Visible course={step.course} onSaved={step.onSaved} />
      <Outside {...step} />
      <Pair>
        <CategoryField
          value={v.category}
          known={categories}
          onChange={(category) => set({ category })}
          error={fields.category}
        />
        {!kids && (
          <Select
            label={t.difficulty}
            options={t.difficulties}
            value={v.difficulty}
            onChange={(e) => set({ difficulty: e.target.value as Values['difficulty'] })}
            error={fields.difficulty}
          />
        )}
      </Pair>
      <ImagePart {...step} kids={kids} />
      <TextEditor
        label={t.summary}
        hint={t.summaryHint}
        maxLength={4000}
        rows={4}
        value={v.summary}
        onChange={(summary) => set({ summary })}
        error={fields.summary}
      />
      <TextArea
        label={t.goals}
        rows={3}
        maxLength={2000}
        value={v.goals}
        onChange={(e) => set({ goals: e.target.value })}
        error={fields.goals}
      />
      <Select
        label={say(t.look)}
        options={{ '': t.sameLook, ...looksHere(step.course.level ?? v.level) }}
        value={v.level}
        onChange={(e) => set({ level: e.target.value as Values['level'] })}
        error={fields.level}
      />
      <div>
        <Switch
          label={say(t.template)}
          on={v.is_template}
          onChange={(is_template) => set({ is_template })}
        />
        <p className="text-muted">{say(t.templateHint)}</p>
      </div>
    </>
  );
}

function ImagePart({ course, v, set, onSaved, kids }: StepProps & { kids: boolean }) {
  const [open, setOpen] = useState<'library' | 'design' | 'remove' | null>(null);
  const [dropped, setDropped] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const look = { id: course.id, drawing: v.drawing, world: v.world };
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const use = (photo: Image) => {
    setOpen(null);
    setDropped(null);
    setBusy(true);
    setProblem(null);
    // Los textos y dibujos que ya tenía quedan encima
    const { background = 'white', elements = [] } = course.cover ?? {};
    courses
      .cover(course.id, { background, image: { id: photo.id, ratio: photo.ratio }, elements })
      .then(onSaved, (e: unknown) => setProblem(asApiError(e).message))
      .finally(() => setBusy(false));
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files[0];
    if (!file) return;
    setDropped(file);
    setOpen('library');
  };
  return (
    <div role="group" aria-label={t.image} className="grid gap-3">
      <p className="font-semibold">{t.image}</p>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
        <span className="grid content-start gap-1">
          <CourseArt course={{ ...look, cover: course.cover }} className="rounded-xl" />
          <ArtCredit course={course} />
        </span>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          className={`grid content-center justify-items-center gap-1.5 rounded-xl border-2 border-dashed p-4 text-center ${over ? 'border-brand bg-brand-tint' : 'border-line'}`}
        >
          <span className="font-semibold">{t.drop}</span>
          <span className="text-muted text-[0.9375rem]">{t.size}</span>
          <Button look="plain" disabled={busy} onClick={() => setOpen('library')}>
            {course.cover ? t.change : t.choose}
          </Button>
        </div>
      </div>
      {problem && <Notice>{problem}</Notice>}
      <div className="flex flex-wrap gap-x-5">
        <Quiet onClick={() => setOpen('design')}>{t.design}</Quiet>
        {course.cover && <Quiet onClick={() => setOpen('remove')}>{t.remove}</Quiet>}
      </div>
      {(!course.cover || kids) && (
        <details className="border-line rounded-xl border px-4 py-1">
          <summary className="min-h-11 cursor-pointer content-center font-semibold">
            {t.drawing}
          </summary>
          <div className="grid gap-4 pb-4">
            <p className="text-muted">{kids ? t.drawingKids : t.drawingHint}</p>
            <div className="flex flex-wrap gap-3">
              {worldColors.map((color, i) => (
                <button
                  key={color}
                  type="button"
                  aria-label={t.color(i + 1)}
                  aria-pressed={worldOf(look) === i + 1}
                  onClick={() => set({ world: i + 1 })}
                  className={`${color} aria-pressed:outline-ink size-11 rounded-full outline-offset-3 aria-pressed:outline-4`}
                />
              ))}
            </div>
            <DrawingPicker value={drawingOf(look)} onPick={(drawing) => set({ drawing })} />
          </div>
        </details>
      )}
      {open === 'library' && (
        <Library
          crop
          file={dropped}
          onPick={use}
          onClose={() => {
            setOpen(null);
            setDropped(null);
          }}
        />
      )}
      {open === 'design' && (
        <CoverEditor
          course={course}
          onClose={() => setOpen(null)}
          onSaved={(next) => {
            onSaved(next);
            setOpen(null);
          }}
        />
      )}
      {open === 'remove' && (
        <Confirm
          title={t.remove}
          detail={t.removeDetail}
          action={common.confirm}
          onConfirm={async () => onSaved(await courses.cover(course.id, null))}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
