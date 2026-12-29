import { Cancel } from '../ui/Cancel';
import { type FormEvent, useState } from 'react';

import { type ApiError, asApiError } from '../http';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { api, type Institution } from './api';
import { texts } from './texts';

const t = texts.status;

export function StatusForm({
  institution,
  onSaved,
  onClose,
}: {
  institution: Institution;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const suspending = institution.status === 'ACTIVE';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.changeStatus(institution.id, suspending ? 'suspend' : 'reactivate', reason);
      onSaved();
    } catch (e) {
      setError(asApiError(e));
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={suspending ? t.suspendTitle(institution.name) : t.reactivateTitle(institution.name)}
      onClose={onClose}
    >
      <form onSubmit={(event) => void submit(event)} className="grid gap-5" noValidate>
        <p>{suspending ? t.suspendDetail : t.reactivateDetail}</p>
        {error && Object.keys(error.fields).length === 0 && <Notice>{error.message}</Notice>}
        <Field
          label={t.reason}
          hint={t.reasonHint}
          value={reason}
          maxLength={300}
          onChange={(e) => setReason(e.target.value)}
          error={error?.fields.reason}
          autoFocus
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={busy}>
            {suspending ? texts.list.suspend : texts.list.reactivate}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
