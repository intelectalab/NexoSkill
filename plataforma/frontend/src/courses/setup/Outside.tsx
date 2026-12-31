import { useContext } from 'react';

import { useMay } from '../../permissions';
import { TemplateContext } from '../../template';
import { Check } from '../../ui/Check';
import { Switch } from '../../ui/Switch';
import { texts } from './texts';
import type { StepProps } from './values';

const t = texts.visible;

/** «Se muestra en la página pública»: es del curso, tenga o no un precio. */
export function Outside({ v, set }: Pick<StepProps, 'v' | 'set'>) {
  const may = useMay('courses.publish');
  const { personal = false } = useContext(TemplateContext);
  // La cuenta personal de un docente no tiene página pública de cursos
  if (!may || personal) return null;
  return (
    <div className="grid gap-1">
      <Switch label={t.outside} on={v.is_public} onChange={(is_public) => set({ is_public })} />
      <p className="text-muted">{t.outsideHint}</p>
      {v.is_public && (
        <Check checked={v.is_featured} onChange={(e) => set({ is_featured: e.target.checked })}>
          {t.first}
        </Check>
      )}
    </div>
  );
}
