import { useEffect, useRef, useState } from 'react';

import { QuizFields } from '../../grades/QuizFields';
import { TaskFields } from '../../grades/TaskFields';
import { isShared } from '../../participation/api';
import { SharedFields } from '../../participation/SharedFields';
import { moved } from '../../questions/kinds/rows';
import { Recorder } from '../../questions/audio';
import { FaceFields } from '../../questions/FaceFields';
import { FaceContext, faceOf } from '../../questions/presentation';
import { QuestionPicker } from '../../questions/QuestionPicker';
import { PackageFields } from '../../scorm/PackageFields';
import { ToolFields } from '../../tools/ToolFields';
import type { Level } from '../../theme/palette';
import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import { fromLocal, toLocal } from '../../dates';
import { numberOrEmpty } from '../../questions/kinds/define';
import { TextEditor } from '../../ui/TextEditor';
import { CertificateSettings } from '../../certificates/CourseCertificate';
import { useMay } from '../../permissions';
import { courses, type ItemType, type LinkShow } from '../api';
import { isSeen } from '../Content';
import { LinkCard } from '../LinkCard';
import { PracticeFields } from '../PracticeFields';
import { SlidesField } from '../SlidesField';
import { texts } from '../texts';
import { BookField } from './BookField';
import { FileRow, Upload, useUpload } from './Uploads';
import type { Values } from './values';
import { useSay } from '../../template';

const t = texts.item;

interface Props {
  courseId: string;
  type: ItemType;
  kinder: boolean;
  /** El de los alumnos del curso. */
  level: Level;
  /** Se está creando, no cambiando. */
  fresh: boolean;
  values: Values;
  /** Lo que se pide antes de abrirlo, en frases. */
  opens?: string[];
  /** Con una función cuando llega algo tarde, como un archivo: lo escrito entretanto no se pierde. */
  onChange: (change: (now: Values) => Partial<Values>) => void;
  errors: Record<string, string>;
}

/** Lo propio de cada tipo. Lo que tienen todos va a la derecha. */
export function OwnFields({
  courseId,
  type,
  kinder,
  level,
  fresh,
  values: v,
  opens,
  onChange,
  errors,
}: Props) {
  const say = useSay();
  const may = useMay('certificates.manage');
  const set = (next: Partial<Values>) => onChange(() => next);
  const details = (label: string, hint: string, maxLength = 5000) => (
    <TextEditor
      label={label}
      hint={hint}
      rows={4}
      maxLength={maxLength}
      value={v.text}
      onChange={(text) => set({ text })}
      error={errors.text}
    />
  );
  const shows = (
    <Select
      label={t.show}
      options={
        // Salir del curso ya no se ofrece: queda donde se eligió antes
        v.show === 'SAME' ? t.shows : Object.fromEntries(Object.entries(t.shows).slice(0, 3))
      }
      value={v.show}
      onChange={(e) => set({ show: e.target.value as LinkShow })}
    />
  );
  switch (type) {
    case 'LABEL':
    case 'TEXT':
      return (
        <>
          <TextEditor
            size="full"
            label={t.text}
            rows={type === 'TEXT' ? 16 : 6}
            maxLength={20000}
            value={v.text}
            onChange={(text) => set({ text })}
            error={errors.text}
          />
          {type === 'TEXT' && !kinder && shows}
        </>
      );
    case 'LINK':
      return (
        <>
          <LinkAddress courseId={courseId} v={v} onChange={onChange} error={errors.url} />
          {details(t.about, t.linkAbout)}
          <div className="grid gap-1">
            {shows}
            {v.show !== 'TAB' && v.show !== 'SAME' && v.preview?.frames === false && (
              <p className="text-warn">{say(t.showRefused)}</p>
            )}
          </div>
        </>
      );
    case 'DOCUMENT':
      return (
        <>
          <div className="grid gap-2">
            {v.file && (
              <ul>
                <FileRow file={v.file} />
              </ul>
            )}
            <Upload
              kind="document"
              error={errors.file_id}
              onUploaded={(file) =>
                onChange((now) => ({
                  file,
                  title: now.title || file.name.replace(/\.[a-z0-9]+$/i, ''),
                }))
              }
            />
          </div>
          {details(t.about, t.fileAbout)}
          {v.file && isSeen(v.file) && !kinder && shows}
          <Check checked={v.download} onChange={(e) => set({ download: e.target.checked })}>
            {t.download}
          </Check>
          <p className="text-muted">{t.downloadHint}</p>
        </>
      );
    case 'AUDIO':
      return (
        <>
          <AudioPart v={v} set={set} error={errors.file_id} />
          {details(t.transcript, t.transcriptHint, 20000)}
        </>
      );
    case 'FOLDER':
      return (
        <>
          <div className="grid gap-2">
            <p className="font-semibold">{t.files}</p>
            {v.folder.length > 0 && (
              <ul className="grid gap-2">
                {v.folder.map((f, i) => (
                  <FileRow
                    key={f.id}
                    file={f}
                    onUp={i === 0 ? null : () => set({ folder: moved(v.folder, i, i - 1) })}
                    onDown={
                      i === v.folder.length - 1
                        ? null
                        : () => set({ folder: moved(v.folder, i, i + 1) })
                    }
                    onRemove={() => set({ folder: v.folder.filter((x) => x.id !== f.id) })}
                  />
                ))}
              </ul>
            )}
            <Upload
              kind="document"
              multiple
              error={errors.file_ids}
              onUploaded={(file) => onChange((now) => ({ folder: [...now.folder, file] }))}
            />
          </div>
          {details(t.about, t.folderAbout)}
          <Check checked={v.download} onChange={(e) => set({ download: e.target.checked })}>
            {t.downloads}
          </Check>
          <p className="text-muted">{t.downloadsHint}</p>
        </>
      );
    case 'BOOK':
      return (
        <BookField
          courseId={courseId}
          pages={v.pages}
          onChange={(change) => onChange((now) => ({ pages: change(now.pages) }))}
          errors={errors}
        />
      );
    case 'SLIDES':
      return (
        <SlidesField
          value={v.slides}
          level={level}
          onChange={(slides) => set({ slides })}
          errors={errors}
        />
      );
    case 'ACTIVITY':
      return (
        <>
          {/* A un niño se le muestran siempre igual */}
          {!kinder && (
            <FaceFields
              courseId={courseId}
              picked={v.chosen}
              value={faceOf(v.face)}
              onChange={(next) => onChange((now) => ({ face: { ...faceOf(now.face), ...next } }))}
              errors={{ layout: errors.layout, style: errors.style }}
            />
          )}
          <FaceContext value={faceOf(kinder ? null : v.face)}>
            <QuestionPicker
              courseId={courseId}
              picked={v.chosen}
              onChange={(chosen) => set({ chosen })}
              error={errors.question_ids}
            />
          </FaceContext>
        </>
      );
    case 'PRACTICE':
      return (
        <>
          <PracticeFields
            courseId={courseId}
            value={v.practice}
            onChange={(practice) => set({ practice })}
            errors={errors}
          />
          {!kinder && details(t.about, t.practiceAbout)}
        </>
      );
    case 'QUIZ':
      return (
        <QuizFields
          courseId={courseId}
          value={v.quiz}
          onChange={(quiz) => set({ quiz })}
          window={v.rule}
          opens={opens}
          errors={errors}
        />
      );
    case 'TASK':
      return (
        <TaskFields
          value={v.task}
          onChange={(change) =>
            onChange((now) => ({ task: typeof change === 'function' ? change(now.task) : change }))
          }
          errors={errors}
          kinder={kinder}
        />
      );
    case 'SCORM':
      return (
        <PackageFields
          courseId={courseId}
          value={v.scorm}
          onChange={(change) => onChange((now) => ({ scorm: change(now.scorm) }))}
          onTitle={(title) => onChange((now) => ({ title: now.title || title.slice(0, 160) }))}
          errors={errors}
        />
      );
    case 'EXTERNAL':
      return (
        <ToolFields value={v.external} onChange={(external) => set({ external })} errors={errors} />
      );
    case 'CERTIFICATE':
      return (
        <>
          <p className="text-muted">{say(texts.certificate)}</p>
          {may && (
            <CertificateSettings
              courseId={courseId}
              chosen={v.certificate}
              onChoose={(certificate) => set({ certificate })}
            />
          )}
        </>
      );
    default:
      return (
        isShared(type) &&
        v.shared && (
          <>
            <SharedFields
              type={type}
              courseId={courseId}
              kinder={kinder}
              value={v.shared}
              onChange={(shared) => set({ shared })}
              errors={errors}
            />
            {type === 'LIVE' && fresh && <Repeat v={v} set={set} errors={errors} />}
          </>
        )
      );
  }
}

/** La dirección y, al terminar de escribirla, cómo se presenta ese sitio. */
function LinkAddress({
  courseId,
  v,
  onChange,
  error,
}: {
  courseId: string;
  v: Values;
  onChange: Props['onChange'];
  error: string | undefined;
}) {
  const [state, setState] = useState<'looking' | 'nothing' | null>(null);
  const asked = useRef(v.url.trim());
  const look = () => {
    const url = v.url.trim();
    if (url === asked.current || !/^https:\/\/[^\s/]+\.[^\s]+$/.test(url)) return;
    asked.current = url;
    setState('looking');
    courses.linkPreview(courseId, url).then(
      (preview) => {
        if (asked.current !== url) return;
        setState(preview ? null : 'nothing');
        onChange((now) =>
          now.url.trim() === url
            ? { preview, title: now.title || (preview?.title.slice(0, 160) ?? '') }
            : {},
        );
      },
      // El enlace sirve igual sin su tarjeta
      () => asked.current === url && setState('nothing'),
    );
  };
  // Pegarla y guardar enseguida también la trae
  const latest = useRef(look);
  useEffect(() => {
    latest.current = look;
  });
  useEffect(() => {
    const timer = setTimeout(() => latest.current(), 700);
    return () => clearTimeout(timer);
  }, [v.url]);
  return (
    <div className="grid gap-3">
      <Field
        label={t.url}
        hint={t.urlHint}
        type="url"
        inputMode="url"
        placeholder="https://www.gob.pe/sunafil"
        value={v.url}
        onChange={(e) => {
          const url = e.target.value;
          asked.current = '';
          setState(null);
          onChange(() => ({ url, preview: null }));
        }}
        onBlur={look}
        error={error}
      />
      {state && (
        <p role="status" className="text-muted">
          {t.preview[state]}
        </p>
      )}
      {v.preview && (
        <>
          <LinkCard preview={v.preview} url={v.url} />
          <Button
            look="plain"
            className="justify-self-start"
            onClick={() => onChange(() => ({ preview: null }))}
          >
            {t.preview.remove}
          </Button>
        </>
      )}
    </div>
  );
}

/** Subirlo o grabarlo aquí mismo. */
function AudioPart({
  v,
  set,
  error,
}: {
  v: Values;
  set: (next: Partial<Values>) => void;
  error: string | undefined;
}) {
  const recorded = useUpload('audio', (file) => set({ file }));
  return (
    <div className="grid gap-3">
      {v.file && (
        <ul>
          <FileRow file={v.file} />
        </ul>
      )}
      <Upload kind="audio" error={error} onUploaded={(file) => set({ file })} />
      <Recorder
        maxSeconds={600}
        again={v.file !== null}
        disabled={recorded.busy !== null}
        onRecorded={(audio) =>
          recorded.send([new File([audio], t.recordingName, { type: audio.type })])
        }
      />
      {recorded.busy && <p role="status">{recorded.busy}</p>}
      {recorded.error && <p className="text-bad font-semibold">{recorded.error}</p>}
    </div>
  );
}

/** Solo al crearla: después, cada clase se cambia por separado. */
function Repeat({
  v,
  set,
  errors,
}: {
  v: Values;
  set: (next: Partial<Values>) => void;
  errors: Record<string, string>;
}) {
  const { repeat } = v;
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      <Select
        label={t.repeat}
        options={t.repeats}
        value={repeat.every}
        onChange={(e) =>
          set({ repeat: { ...repeat, every: e.target.value as Values['repeat']['every'] } })
        }
        error={errors['repeat.every']}
      />
      {repeat.every !== '' && (
        <Field
          label={t.times}
          type="number"
          min={2}
          max={40}
          value={repeat.times}
          onChange={(e) => set({ repeat: { ...repeat, times: numberOrEmpty(e.target.value) } })}
          error={errors['repeat.times']}
        />
      )}
      {repeat.every === 'TWICE' && (
        <Field
          label={t.second}
          type="datetime-local"
          value={toLocal(repeat.second)}
          onChange={(e) => set({ repeat: { ...repeat, second: fromLocal(e.target.value) } })}
          error={errors['repeat.second']}
        />
      )}
    </div>
  );
}
