import { useState } from 'react';

import { useMay } from '../permissions';
import { useFeature, useSay } from '../template';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { courses, type Draft } from './api';
import { texts } from './texts';

const t = texts.tabOff;

/** Lo que se arma aquí no lo ven sus alumnos porque su pestaña está apagada: se enciende sin ir a los ajustes. */
export function TabOff({
  course,
  tab,
  onChange,
}: {
  course: Draft;
  tab: 'mocks' | 'practice';
  onChange: (next: Draft) => void;
}) {
  const say = useSay();
  const here = useFeature(tab);
  const edits = useMay('courses.edit');
  const [turned, setTurned] = useState(false);
  const turn = useSubmit(async () => {
    const next = await courses.settings(
      course.id,
      tab === 'mocks' ? { has_mocks: true } : { has_practice: true },
    );
    setTurned(true);
    onChange(next);
  });
  const off = (tab === 'mocks' ? course.has_mocks : course.has_practice) === false;
  if (!here || (!off && !turned)) return null;
  return (
    <div className="bg-soft flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
      <p role="status" className="min-w-0 flex-1 basis-60">
        {say(off ? t.off[tab] : t.on[tab])}
      </p>
      {off && edits && (
        <Button look="plain" onClick={turn.run} disabled={turn.busy}>
          {t.turn[tab]}
        </Button>
      )}
      {turn.message && <Notice>{turn.message}</Notice>}
    </div>
  );
}
