import { Cancel } from '../../ui/Cancel';
import { useMemo, useState } from 'react';

import { Editor } from '../../questions/board/Editor';
import { blank, coverTemplates, toDraft, toScene } from '../../questions/board/lookOnly';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Notice } from '../../ui/Notice';
import { useSubmit } from '../../ui/useSubmit';
import { courses, type Draft } from '../api';
import { texts } from '../texts';

const t = texts.cover;

/** La imagen del curso, armada con textos y dibujos. */
export function CoverEditor({
  course,
  onSaved,
  onClose,
}: {
  course: Draft;
  onSaved: (draft: Draft) => void;
  onClose: () => void;
}) {
  const [scene, setScene] = useState(() => (course.cover ? toDraft(course.cover) : blank()));
  const templates = useMemo(() => coverTemplates(course.title), [course.title]);
  const save = useSubmit(async () => {
    onSaved(await courses.cover(course.id, toScene(scene)));
  });
  return (
    <Dialog title={t.title} onClose={onClose} size="full">
      <div className="grid gap-5">
        {save.message && <Notice>{save.message}</Notice>}
        <Editor
          value={scene}
          onChange={setScene}
          errors={Object.fromEntries(
            Object.entries(save.fields).map(([name, message]) => [
              name.replace(/^cover\./, ''),
              message,
            ]),
          )}
          still={{ templates, wide: true }}
        />
        <div className="flex flex-wrap gap-3">
          <Button onClick={save.run} disabled={save.busy}>
            {t.save}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </div>
    </Dialog>
  );
}
