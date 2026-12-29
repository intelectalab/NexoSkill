import { Package as Box } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Drop } from '../courses/form/Uploads';
import { asApiError } from '../http';
import { numberOrEmpty } from '../questions/kinds/define';
import { useSay } from '../template';
import { Field } from '../ui/Field';
import { Select } from '../ui/Select';
import { TextEditor } from '../ui/TextEditor';
import { checked, type Package, type Policy, scorm, type ScormSettings } from './api';
import { texts } from './texts';

const t = texts.form;

/** El paquete y cómo se cuenta. */
export function PackageFields({
  courseId,
  value,
  onChange,
  onTitle,
  errors,
}: {
  courseId: string;
  value: ScormSettings;
  /** Con una función: el paquete llega mientras se escribe lo demás. */
  onChange: (change: (now: ScormSettings) => ScormSettings) => void;
  /** El nombre que trae el paquete, por si todavía no tiene título. */
  onTitle: (title: string) => void;
  errors: Record<string, string>;
}) {
  const say = useSay();
  const [percent, setPercent] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (next: Partial<ScormSettings>) => onChange((now) => ({ ...now, ...next }));
  const shown = value.package ?? null;

  const latest = useRef({ onChange, onTitle });
  useEffect(() => {
    latest.current = { onChange, onTitle };
  });
  // También si volvió a este formulario y se seguía revisando
  const waits = shown?.status === 'CHECKING' ? shown.id : null;
  useEffect(() => {
    if (waits === null || !shown) return;
    const controller = new AbortController();
    void checked(courseId, shown, controller.signal).then((done) => {
      if (controller.signal.aborted || done.status === 'CHECKING') return;
      latest.current.onChange((now) =>
        now.package_id === done.id ? { ...now, package: done } : now,
      );
      if (done.title) latest.current.onTitle(done.title);
    });
    return () => controller.abort();
    // Solo cuando empieza a revisarse otro
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, waits]);

  const send = async (file: File | undefined) => {
    if (!file) return;
    setProblem(null);
    setPercent(0);
    try {
      const stored = await scorm.upload(courseId, file, setPercent);
      set({ package_id: stored.id, package: stored });
    } catch (e) {
      const { fields, message } = asApiError(e);
      setProblem(Object.values(fields)[0] ?? message);
    }
    setPercent(null);
  };

  return (
    <>
      <div className="grid gap-3">
        {shown && <Ready shown={shown} />}
        <Drop
          label={shown ? t.another : t.drop}
          hint={shown ? t.anotherHint : t.hint}
          accept=".zip,application/zip"
          busy={percent === null ? null : t.sending(percent)}
          error={
            problem ??
            (shown?.status === 'REJECTED' ? shown.problem : undefined) ??
            errors['scorm.package_id']
          }
          onFiles={([file]) => void send(file)}
        />
      </div>
      <TextEditor
        label={t.text}
        hint={t.textHint}
        rows={3}
        maxLength={5000}
        value={value.text}
        onChange={(text) => set({ text })}
        error={errors['scorm.text']}
      />
      <div className="grid items-start gap-4 sm:grid-cols-3">
        <Field
          label={t.attempts}
          hint={t.attemptsHint}
          type="number"
          min={1}
          max={10}
          value={value.attempts ?? ''}
          onChange={(e) => set({ attempts: numberOrEmpty(e.target.value) })}
          error={errors['scorm.attempts']}
        />
        <Select
          label={t.policy}
          options={t.policies}
          value={value.policy}
          onChange={(e) => {
            const policy = e.target.value as Policy;
            onChange((now) => ({
              ...now,
              policy,
              // Sin nota no pesa: al volver a contarla, el peso de siempre
              weight: policy !== 'NONE' && Number(now.weight) === 0 ? 10 : now.weight,
            }));
          }}
          error={errors['scorm.policy']}
        />
        {value.policy !== 'NONE' && (
          <Field
            label={t.weight}
            hint={t.weightHint}
            type="number"
            min={0}
            max={1000}
            step="any"
            value={value.weight}
            onChange={(e) => set({ weight: numberOrEmpty(e.target.value) })}
            error={errors['scorm.weight']}
          />
        )}
      </div>
      {value.policy !== 'NONE' && <p className="bg-soft rounded-xl p-4">{say(t.warning)}</p>}
    </>
  );
}

function Ready({ shown: p }: { shown: Package }) {
  if (p.status === 'REJECTED') return null;
  return (
    <div className="bg-soft grid gap-2 rounded-xl p-4">
      <p className="flex items-center gap-3">
        <Box aria-hidden="true" className="text-brand-ink size-6 shrink-0" />
        <span className="min-w-0">
          <span className="block font-semibold break-words">{p.title ?? p.name}</span>
          <span role="status" className="text-muted block text-[0.9375rem]">
            {p.status === 'CHECKING'
              ? t.checking
              : [p.version && t.kind(p.version), p.mastery !== null && t.mastery(p.mastery)]
                  .filter(Boolean)
                  .join('. ')}
          </span>
        </span>
      </p>
      {p.status === 'CHECKING' && <p className="text-muted">{t.checkingNote}</p>}
      {(p.lessons ?? 0) > 1 && (
        <p className="text-warn font-semibold">{t.lessons(p.lessons ?? 0)}</p>
      )}
    </div>
  );
}
