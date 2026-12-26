import { fromLocal, toLocal } from '../dates';
import { FileRow, Upload } from '../courses/form/Uploads';
import { numberOrEmpty } from '../questions/kinds/define';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Select } from '../ui/Select';
import { TextEditor } from '../ui/TextEditor';
import type { TaskSettings, WorkType } from './api';
import { useSay } from '../template';
import { RubricForm } from './RubricForm';
import { texts } from './texts';
import { Weight } from './Weight';

const t = texts.taskForm;

export const emptyTask: TaskSettings = {
  weight: 10,
  text: '',
  due_at: null,
  late: 'NO',
  penalty: 10,
  allow_text: false,
  allow_file: true,
  types: ['PDF', 'IMAGE', 'WORD'],
  max_files: 3,
  max_mb: 10,
  criteria: [],
  by_team: false,
  files: [],
};

interface Props<T> {
  value: T;
  onChange: (next: T) => void;
  errors: Record<string, string>;
}

const more = ['graded.types', 'graded.max_files', 'graded.max_mb', 'graded.weight'];

export function TaskFields({
  value,
  onChange,
  errors,
  kinder,
}: Omit<Props<TaskSettings>, 'onChange'> & {
  /** Con una función parte de lo último: las guías llegan una por una. */
  onChange: (next: TaskSettings | ((now: TaskSettings) => TaskSettings)) => void;
  kinder: boolean;
}) {
  const say = useSay();
  const wrong = more.some((name) => errors[name]);
  return (
    <>
      <TextEditor
        size="full"
        label={t.text}
        rows={6}
        maxLength={20000}
        value={value.text}
        onChange={(text) => onChange({ ...value, text })}
        error={errors['graded.text']}
      />
      {!kinder && (
        <fieldset className="grid gap-3">
          <legend className="mb-2 font-semibold">{t.guides}</legend>
          {value.files.length > 0 && (
            <ul className="grid gap-2">
              {value.files.map((file) => (
                <FileRow
                  key={file.id}
                  file={file}
                  onRemove={() =>
                    onChange({ ...value, files: value.files.filter((f) => f.id !== file.id) })
                  }
                />
              ))}
            </ul>
          )}
          {value.files.length < 10 && (
            <Upload
              kind="document"
              use="task"
              multiple
              label={t.dropGuides}
              error={errors['graded.files']}
              onUploaded={(file) =>
                onChange((now) => ({ ...now, files: [...now.files, file].slice(0, 10) }))
              }
            />
          )}
          <p className="text-muted">{say(t.guidesHint)}</p>
        </fieldset>
      )}
      <Field
        label={t.due}
        type="datetime-local"
        value={toLocal(value.due_at)}
        onChange={(e) => onChange({ ...value, due_at: fromLocal(e.target.value) })}
        error={errors['graded.due_at']}
      />
      {value.due_at !== null && (
        <Select
          label={t.late}
          options={t.lates}
          value={value.late}
          onChange={(e) => onChange({ ...value, late: e.target.value as TaskSettings['late'] })}
        />
      )}
      {value.due_at !== null && value.late === 'PENALTY' && (
        <Field
          label={t.penalty}
          hint={t.penaltyHint}
          type="number"
          min={1}
          max={100}
          value={value.penalty}
          onChange={(e) => onChange({ ...value, penalty: numberOrEmpty(e.target.value) })}
          error={errors['graded.penalty']}
        />
      )}
      {kinder ? (
        <p className="text-muted">{t.kinder}</p>
      ) : (
        <fieldset className="grid gap-2">
          <legend className="mb-2 font-semibold">{t.how}</legend>
          <Check
            checked={value.allow_file}
            onChange={(e) => onChange({ ...value, allow_file: e.target.checked })}
            error={errors['graded.allow_file']}
          >
            {t.allowFile}
          </Check>
          <Check
            checked={value.allow_text}
            onChange={(e) => onChange({ ...value, allow_text: e.target.checked })}
          >
            {t.allowText}
          </Check>
        </fieldset>
      )}
      <RubricForm
        value={value.criteria}
        onChange={(criteria) => onChange({ ...value, criteria })}
        error={errors['graded.criteria']}
      />
      <details key={String(wrong)} open={wrong} className="border-line border-y py-2">
        <summary className="min-h-11 cursor-pointer content-center font-semibold">{t.more}</summary>
        <div className="grid gap-5 py-3">
          {!kinder && (
            <Check
              checked={value.by_team}
              onChange={(e) => onChange({ ...value, by_team: e.target.checked })}
            >
              {t.byTeam}
            </Check>
          )}
          {!kinder && value.by_team && <p className="text-muted">{t.byTeamHint}</p>}
          {!kinder && value.allow_file && (
            <>
              <fieldset className="grid gap-2">
                <legend className="mb-2 font-semibold">{t.types}</legend>
                <div className="grid sm:grid-cols-2">
                  {(Object.keys(texts.workTypes) as WorkType[]).map((type) => (
                    <Check
                      key={type}
                      checked={value.types.includes(type)}
                      onChange={(e) =>
                        onChange({
                          ...value,
                          types: e.target.checked
                            ? [...value.types, type]
                            : value.types.filter((x) => x !== type),
                        })
                      }
                    >
                      {texts.workTypes[type]}
                    </Check>
                  ))}
                </div>
                {errors['graded.types'] && (
                  <p className="text-bad font-semibold">{errors['graded.types']}</p>
                )}
              </fieldset>
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <Field
                  label={t.maxFiles}
                  type="number"
                  min={1}
                  max={20}
                  value={value.max_files}
                  onChange={(e) => onChange({ ...value, max_files: numberOrEmpty(e.target.value) })}
                  error={errors['graded.max_files']}
                />
                <Field
                  label={t.maxMb}
                  type="number"
                  min={1}
                  max={25}
                  value={value.max_mb}
                  onChange={(e) => onChange({ ...value, max_mb: numberOrEmpty(e.target.value) })}
                  error={errors['graded.max_mb']}
                />
              </div>
            </>
          )}
          <Weight
            value={value.weight}
            onChange={(weight) => onChange({ ...value, weight })}
            error={errors['graded.weight']}
          />
        </div>
      </details>
    </>
  );
}
