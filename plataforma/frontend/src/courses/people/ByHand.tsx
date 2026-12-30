import { type ReactNode, useState } from 'react';

import { useMay } from '../../permissions';
import { navigate } from '../../router';
import { useFeature, useSay } from '../../template';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import type { InParts, Person } from '../api';
import { peopleTexts } from './texts';

const t = peopleTexts.byHand;

interface Asked {
  run: () => void;
  person: Person | undefined;
}

/**
 * Antes de matricular a mano en un curso que se paga por partes: entra a todo sin pagar. Se dice una vez; al
 * aceptarlo, no se repite mientras siga abierta la misma pantalla.
 */
export function useByHand(
  inParts: InParts | undefined,
  /** Sin él, la venta se abre sin elegir el curso. */
  courseId?: string,
  /** Desde una sección: a qué cursos lleva. */
  titles: string[] = [],
): [ask: (run: () => void, person?: Person) => void, dialog: ReactNode] {
  const say = useSay();
  const sells = [useFeature('sales'), useMay('sales.manage')].every(Boolean);
  const [known, setKnown] = useState(false);
  const [asked, setAsked] = useState<Asked | null>(null);
  const ask = (run: () => void, person?: Person) => {
    if (!inParts || known) run();
    else setAsked({ run, person });
  };
  return [
    ask,
    asked && inParts && (
      <Dialog title={t.title} onClose={() => setAsked(null)}>
        <div className="grid gap-5">
          <p>{say(titles.length > 0 ? t.section(titles) : t.detail[inParts])}</p>
          <div className="flex flex-wrap gap-3">
            <Button
              onClick={() => {
                setKnown(true);
                setAsked(null);
                asked.run();
              }}
            >
              {t.yes}
            </Button>
            {sells && (
              <Button
                look="plain"
                onClick={() =>
                  navigate('/ventas', {
                    open: JSON.stringify({ course: courseId, person: asked.person }),
                  })
                }
              >
                {t.sell}
              </Button>
            )}
          </div>
        </div>
      </Dialog>
    ),
  ];
}
