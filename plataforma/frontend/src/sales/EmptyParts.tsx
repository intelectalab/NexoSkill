import { courses, type Draft } from '../courses/api';
import { texts as courseTexts } from '../courses/texts';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { texts } from './moduleTexts';

const t = texts.missing;

/** En «Contenido»: las cuotas que no abren nada. No se cierra a mano: se va cuando cada una tiene su módulo. */
export function EmptyParts({
  course,
  edits,
  onChange,
}: {
  course: Draft;
  edits: boolean;
  onChange: (draft: Draft) => void;
}) {
  const parts = course.empty_parts ?? [];
  const add = useSubmit(async () => {
    let at = course.sections.length;
    for (let left = parts.length; left > 0; left--)
      onChange(await courses.addSection(course.id, courseTexts.editor.newSection(++at)));
  });
  if (parts.length === 0) return null;
  return (
    <div
      role="status"
      className="bg-warn-soft text-warn grid justify-items-start gap-3 rounded-xl p-4"
    >
      <p>{t.said(parts)}</p>
      {add.message && <Notice>{add.message}</Notice>}
      {edits && (
        <Button look="plain" onClick={add.run} disabled={add.busy}>
          {t.add(parts.length)}
        </Button>
      )}
    </div>
  );
}
