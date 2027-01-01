import { Cancel } from '../ui/Cancel';
import { useState } from 'react';

import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useSubmit } from '../ui/useSubmit';
import { certificates, type CourseCertificates } from './api';
import { texts } from './texts';
import { useSay } from '../template';

const t = texts.course;

/** Anular un certificado, con su motivo. */
export function Revoke({
  id,
  name,
  onDone,
  onClose,
}: {
  id: string;
  name: string;
  onDone: (course: CourseCertificates) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [reason, setReason] = useState('');
  const form = useSubmit(async () => onDone(await certificates.revoke(id, reason)));
  return (
    <Dialog title={t.revokeTitle(name)} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <p>{say(t.revokeDetail)}</p>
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
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
