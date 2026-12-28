import { useState } from 'react';

import { PageTitle } from '../ui/PageTitle';
import { courses } from '../courses/api';
import { kinds } from '../questions/kinds';
import { type Picked, QuestionPicker } from '../questions/QuestionPicker';
import { CopyLink } from '../teachers/CopyLink';
import { Loaded } from '../ui/Loaded';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { texts } from './texts';

const t = texts.pick;
const byTeacher = Object.keys(kinds).filter((k) => kinds[k]?.byTeacher);

/** La abre el formulario de Moodle: el docente elige una pregunta de su banco y se lleva su código. */
export function PickForMoodle() {
  const [list, error] = useLoad((signal) => courses.list('', signal), 'courses');
  const [course, setCourse] = useState('');
  const [picked, setPicked] = useState<Picked[]>([]);
  const one = picked[0];
  return (
    <section className="grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-6">
      <header className="grid gap-2">
        <PageTitle>{t.title}</PageTitle>
        <p className="text-muted max-w-[66ch]">{t.about}</p>
      </header>
      <Loaded value={list} error={error}>
        {(all) => (
          <>
            {!one && (
              <Select
                label={t.course}
                options={{ '': t.general, ...Object.fromEntries(all.map((c) => [c.id, c.title])) }}
                value={course}
                onChange={(e) => setCourse(e.target.value)}
              />
            )}
            <QuestionPicker
              key={course}
              courseId={course === '' ? null : course}
              picked={picked}
              onChange={setPicked}
              max={1}
              label={t.question}
              games={false}
              without={byTeacher}
            />
          </>
        )}
      </Loaded>
      {one && (
        <div className="grid gap-2" role="status">
          <CopyLink key={one.id} url={one.id} label={t.code} action={t.copy} />
          <p className="text-muted">{t.paste}</p>
        </div>
      )}
    </section>
  );
}
