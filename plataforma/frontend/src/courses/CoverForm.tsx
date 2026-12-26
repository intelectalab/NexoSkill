import { useMemo, useState } from 'react';

import { Editor } from '../questions/board/Editor';
import { blank, coverTemplates, toDraft, toScene } from '../questions/board/lookOnly';
import { ImageField } from '../questions/ImageField';
import type { Image } from '../questions/images';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { courses, type Draft } from './api';
import { Cover } from './Cover';
import { texts } from './texts';

const t = texts.cover;

/** La portada del curso, en sus ajustes. Se guarda aparte de lo demás. */
export function CoverForm({ course, onSaved }: { course: Draft; onSaved: (draft: Draft) => void }) {
  const [open, setOpen] = useState<'edit' | 'remove' | null>(null);
  const [photo, setPhoto] = useState<Image | null>(null);
  const save = useSubmit(async () => {
    if (!photo) return;
    const { background = 'white', elements = [] } = course.cover ?? {};
    const image = { id: photo.id, ratio: photo.ratio };
    onSaved(await courses.cover(course.id, { background, image, elements }));
    setPhoto(null);
  });
  return (
    <section className="border-line grid max-w-2xl gap-4 border-t pt-6">
      <h2 className="text-2xl font-bold">{t.title}</h2>
      <p className="text-muted">{t.hint}</p>
      {course.cover && (
        <div className="max-w-sm">
          <Cover id={course.id} title={course.title} cover={course.cover} />
        </div>
      )}
      <div className="grid gap-2">
        <ImageField label={t.photo} value={photo} onChange={setPhoto} />
        <p className="text-muted">{t.photoHint}</p>
        {(save.message ?? Object.values(save.fields)[0]) && (
          <Notice>{save.message ?? Object.values(save.fields)[0]}</Notice>
        )}
        {photo && (
          <Button className="justify-self-start" onClick={save.run} disabled={save.busy}>
            {t.save}
          </Button>
        )}
      </div>
      <p className="-mb-2 font-semibold">{t.design}</p>
      <div className="flex flex-wrap gap-3">
        <Button look="plain" onClick={() => setOpen('edit')}>
          {course.cover ? t.change : t.create}
        </Button>
        {course.cover && (
          <Button look="plain" onClick={() => setOpen('remove')}>
            {t.remove}
          </Button>
        )}
      </div>
      {open === 'remove' && (
        <Confirm
          title={t.remove}
          detail={t.removeDetail}
          action={texts.confirm}
          onConfirm={async () => onSaved(await courses.cover(course.id, null))}
          onClose={() => setOpen(null)}
        />
      )}
      {open === 'edit' && (
        <CoverEditor
          course={course}
          onClose={() => setOpen(null)}
          onSaved={(draft) => {
            onSaved(draft);
            setOpen(null);
          }}
        />
      )}
    </section>
  );
}

function CoverEditor({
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
    <Dialog title={t.title} onClose={onClose} wide>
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
          <Button look="plain" onClick={onClose}>
            {texts.cancel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
