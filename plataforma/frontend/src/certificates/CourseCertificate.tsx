import { useState } from 'react';

import { day } from '../dates';
import { asApiError } from '../http';
import { Tag } from '../participation/common';
import { useMay } from '../permissions';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { certificates, type CourseCertificates } from './api';
import { MissingList } from './MyCertificates';
import { texts } from './texts';

const t = texts.course;

/** La pestaña «Certificado» de un curso. */
export function CourseCertificate({ courseId }: { courseId: string }) {
  const [data, error, setData] = useLoad(
    (signal) => certificates.course(courseId, signal),
    courseId,
  );
  const [revoking, setRevoking] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const edits = useMay('certificates.manage');

  return (
    <Loaded value={data} error={error}>
      {(shown) => (
        <div className="grid gap-8">
          {edits && <Form courseId={courseId} data={shown} onSaved={setData} />}
          {problem && <Notice>{problem}</Notice>}
          <section className="grid gap-3">
            <h2 className="text-2xl font-bold">{t.issued(shown.issued.length)}</h2>
            {shown.issued.length === 0 ? (
              <p className="text-muted">{t.noneIssued}</p>
            ) : (
              <ul className="border-line bg-surface divide-line divide-y rounded-2xl border">
                {shown.issued.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1 basis-60">
                      <Link to={`/certificado/${c.code}`} className="font-semibold break-words">
                        {c.student}
                      </Link>
                      <p className="text-muted text-[15px]">
                        {day(c.issued_at)}
                        {c.grade !== null && ` · ${c.grade}`} · {c.code}
                      </p>
                      {c.reason && (
                        <p className="text-[15px] break-words">{texts.mine.reason(c.reason)}</p>
                      )}
                    </div>
                    {c.state !== 'VALID' && <Tag warn>{texts.states[c.state]}</Tag>}
                    {edits && c.state !== 'REVOKED' && (
                      <Button
                        look="plain"
                        aria-label={t.revokeTitle(c.student)}
                        onClick={() => setRevoking({ id: c.id, name: c.student })}
                      >
                        {t.revoke}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {shown.settings.is_enabled && (
            <section className="grid gap-3">
              <h2 className="text-2xl font-bold">{t.waiting(shown.waiting.length)}</h2>
              {shown.waiting.length === 0 ? (
                <p className="text-muted">{t.noneWaiting}</p>
              ) : (
                <ul className="border-line bg-surface divide-line divide-y rounded-2xl border">
                  {shown.waiting.map((w) => {
                    const last = shown.issued.find((c) => c.student_id === w.student_id);
                    return (
                      <li
                        key={w.student_id}
                        className="flex flex-wrap items-center gap-3 px-5 py-3"
                      >
                        <div className="min-w-0 flex-1 basis-60">
                          <p className="font-semibold break-words">{w.name}</p>
                          {w.revoked && <p className="text-warn">{t.revokedBefore}</p>}
                          {w.missing.length > 0 ? (
                            <MissingList missing={w.missing} />
                          ) : (
                            <p className="text-ok">{t.readyAgain}</p>
                          )}
                        </div>
                        {edits && w.revoked && last && w.missing.length === 0 && (
                          <Button
                            disabled={busy}
                            onClick={() => {
                              setProblem(null);
                              setBusy(true);
                              certificates
                                .reissue(last.id)
                                .then(setData, (e: unknown) => setProblem(asApiError(e).message))
                                .finally(() => setBusy(false));
                            }}
                          >
                            {t.reissue}
                            <span className="sr-only">: {w.name}</span>
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
          {revoking && (
            <Revoke
              {...revoking}
              onDone={(next) => {
                setData(next);
                setRevoking(null);
              }}
              onClose={() => setRevoking(null)}
            />
          )}
        </div>
      )}
    </Loaded>
  );
}

function Form({
  courseId,
  data,
  onSaved,
}: {
  courseId: string;
  data: CourseCertificates;
  onSaved: (next: CourseCertificates) => void;
}) {
  const s = data.settings;
  const [values, setValues] = useState({
    is_enabled: s.is_enabled,
    needs_pass: s.needs_pass,
    hours: String(s.hours ?? ''),
    valid_months: String(s.valid_months ?? ''),
    signer_name: s.signer_name ?? '',
    signer_role: s.signer_role ?? '',
  });
  const [saved, setSaved] = useState(false);
  const set = (change: Partial<typeof values>) => {
    setValues({ ...values, ...change });
    setSaved(false);
  };
  const form = useSubmit(async () => {
    onSaved(await certificates.save(courseId, values));
    setSaved(true);
  });
  return (
    <form onSubmit={form.onSubmit} className="grid max-w-2xl gap-5" noValidate>
      {form.message && <Notice>{form.message}</Notice>}
      <div>
        <Check checked={values.is_enabled} onChange={(e) => set({ is_enabled: e.target.checked })}>
          <span className="font-semibold">{t.enable}</span>
        </Check>
        <p className="text-muted">{t.enableHint}</p>
      </div>
      {values.is_enabled && (
        <>
          {data.pass === null ? (
            <p className="text-muted">{t.noGrades}</p>
          ) : (
            <div>
              <Check
                checked={values.needs_pass}
                onChange={(e) => set({ needs_pass: e.target.checked })}
              >
                {t.pass(data.pass)}
              </Check>
              <p className="text-muted">{t.passHint}</p>
            </div>
          )}
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label={t.hours}
              hint={t.optional}
              inputMode="numeric"
              value={values.hours}
              onChange={(e) => set({ hours: e.target.value })}
              error={form.fields.hours}
            />
            <Field
              label={t.months}
              hint={t.monthsHint}
              inputMode="numeric"
              value={values.valid_months}
              onChange={(e) => set({ valid_months: e.target.value })}
              error={form.fields.valid_months}
            />
            <Field
              label={t.signer}
              hint={t.optional}
              maxLength={120}
              value={values.signer_name}
              onChange={(e) => set({ signer_name: e.target.value })}
              error={form.fields.signer_name}
            />
            <Field
              label={t.role}
              maxLength={120}
              value={values.signer_role}
              onChange={(e) => set({ signer_role: e.target.value })}
              error={form.fields.signer_role}
            />
          </div>
          <p className="text-muted">{t.note}</p>
        </>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={form.busy}>
          {t.save}
        </Button>
        <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
          {saved && (values.is_enabled ? t.saved : t.savedOff)}
        </p>
      </div>
    </form>
  );
}

function Revoke({
  id,
  name,
  onDone,
  onClose,
}: {
  id: string;
  name: string;
  onDone: (next: CourseCertificates) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const form = useSubmit(async () => onDone(await certificates.revoke(id, reason)));
  return (
    <Dialog title={t.revokeTitle(name)} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <p>{t.revokeDetail}</p>
        <TextArea
          label={t.reason}
          rows={3}
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={form.fields.reason}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.revoke}
          </Button>
          <Button look="plain" onClick={onClose}>
            {texts.cancel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
