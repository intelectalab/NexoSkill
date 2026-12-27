import { useState } from 'react';

import { useMay } from '../permissions';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useSubmit } from '../ui/useSubmit';
import { writeToMissing } from './api';
import { texts } from './texts';

const t = texts.missing;

/** Un mensaje para quienes todavía no entregan. Quien ya entregó no lo recibe. */
export function WriteMissing({
  course,
  item,
  left,
}: {
  course: string;
  item: string;
  left: number;
}) {
  const say = useSay();
  const may = useMay('announcements.send');
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(t.start);
  const [sent, setSent] = useState<number | null>(null);
  const form = useSubmit(async () => {
    setSent((await writeToMissing(course, item, text)).sent);
    setOpen(false);
  });
  if (!may || left === 0) return null;
  if (sent !== null)
    return (
      <p role="status" className="text-ok self-center font-semibold">
        {t.sent(sent)}
      </p>
    );
  return (
    <>
      <Button look="plain" onClick={() => setOpen(true)}>
        {t.open(left)}
      </Button>
      {open && (
        <Dialog title={say(t.title(left))} onClose={() => setOpen(false)}>
          <form className="grid gap-5" noValidate onSubmit={form.onSubmit}>
            <p className="text-muted">{t.detail}</p>
            {form.message && <Notice>{form.message}</Notice>}
            <TextArea
              label={t.text}
              rows={4}
              maxLength={600}
              value={text}
              onChange={(e) => setText(e.target.value)}
              error={form.fields.text}
            />
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={form.busy}>
                {t.send}
              </Button>
              <Button look="plain" onClick={() => setOpen(false)}>
                {t.cancel}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
