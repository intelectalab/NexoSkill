import { useState } from 'react';

import { useSay } from '../template';
import { Button } from '../ui/Button';
import { asStudent } from './asStudent';
import type { Draft } from './api';
import { StudentView } from './form/StudentView';
import { startValues } from './form/values';
import { LearnerContent } from './Learn';
import { texts } from './texts';

const t = texts.seeing;

/** «Ver como alumno»: el curso entero, con lo que aún no se publica. Cada cosa se abre como muestra. */
export function CoursePreview({ course, onClose }: { course: Draft; onClose: () => void }) {
  const say = useSay();
  const [item, setItem] = useState<string | null>(null);
  const shown = asStudent(course);
  const looked = course.sections.flatMap((s) => s.items).find((i) => i.id === item);
  return (
    <div className="grid gap-6">
      <div className="bg-soft flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl px-5 py-4">
        <p>
          {say(t.note)} {course.has_changes && course.version !== null && t.draft}
        </p>
        <Button autoFocus onClick={onClose}>
          {t.back}
        </Button>
      </div>
      {shown.sections.length === 0 ? (
        <p className="text-muted text-lg">{say(t.empty)}</p>
      ) : (
        <LearnerContent course={shown} onLook={setItem} />
      )}
      {looked && (
        <StudentView
          courseId={course.id}
          type={looked.type}
          values={startValues(looked.type, looked.section_id, looked)}
          onClose={() => setItem(null)}
        />
      )}
    </div>
  );
}
