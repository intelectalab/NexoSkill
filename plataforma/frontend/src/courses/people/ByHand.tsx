import { type ReactNode, useState } from 'react';

import { useMay } from '../../permissions';
import { navigate } from '../../router';
import { byHandHere } from '../../sales/texts';
import { useFeature, useSay } from '../../template';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Select } from '../../ui/Select';
import type { InParts, Paying, Person } from '../api';
import { peopleTexts } from './texts';

const t = peopleTexts.byHand;
const p = peopleTexts.paying;

const useSells = () => [useFeature('sales'), useMay('sales.manage')].every(Boolean);

/** Cómo paga quien entra a mano a un curso por módulos. Solo lo elige quien lleva las ventas; sin elegir, se cobra por módulos. */
export function usePaying(inParts: InParts | undefined): [paying: Paying, fields: ReactNode] {
  const say = useSay();
  const asks = useSells() && inParts === 'MODULES';
  const [charge, setCharge] = useState<NonNullable<Paying['charge']>>('MODULES');
  const [method, setMethod] = useState('CASH');
  if (!asks) return [{}, null];
  return [
    { charge, ...(charge === 'PAID' ? { method } : {}) },
    <div key="paying" data-saved className="grid gap-3">
      <div className="grid gap-1">
        <Select
          label={p.label}
          options={p.options}
          value={charge}
          onChange={(e) => setCharge(e.target.value as typeof charge)}
        />
        <p className="text-muted" aria-live="polite">
          {say(p.are[charge])}
        </p>
      </div>
      {charge === 'PAID' && (
        <Select
          label={p.method}
          options={byHandHere()}
          value={method}
          onChange={(e) => setMethod(e.target.value)}
        />
      )}
    </div>,
  ];
}

interface Asked {
  run: (paying: Paying) => void;
  person: Person | undefined;
}

/**
 * Antes de matricular a mano en un curso que se paga por partes. En cuotas entra a todo sin pagar: se dice una vez y,
 * al aceptarlo, no se repite mientras siga abierta la misma pantalla. Por módulos se elige cada vez cómo paga.
 */
export function useByHand(
  inParts: InParts | undefined,
  /** Sin él, la venta se abre sin elegir el curso. */
  courseId?: string,
  /** Desde una sección: a qué cursos lleva. */
  titles: string[] = [],
): [ask: (run: (paying: Paying) => void, person?: Person) => void, dialog: ReactNode] {
  const say = useSay();
  const sells = useSells();
  const byModules = inParts === 'MODULES';
  const [paying, fields] = usePaying(inParts);
  const [known, setKnown] = useState(false);
  const [asked, setAsked] = useState<Asked | null>(null);
  const ask = (run: (paying: Paying) => void, person?: Person) => {
    if (!inParts || (byModules ? !sells : known)) run({});
    else setAsked({ run, person });
  };
  return [
    ask,
    asked && inParts && (
      <Dialog title={byModules ? p.title : t.title} onClose={() => setAsked(null)}>
        <div className="grid gap-5">
          {byModules ? fields : <p>{say(titles.length > 0 ? t.section(titles) : t.detail)}</p>}
          <div className="flex flex-wrap gap-3">
            <Button
              onClick={() => {
                setKnown(true);
                setAsked(null);
                asked.run(paying);
              }}
            >
              {byModules ? p.yes : t.yes}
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
