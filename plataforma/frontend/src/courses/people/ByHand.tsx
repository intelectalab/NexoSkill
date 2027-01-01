import { type ReactNode, useRef, useState } from 'react';

import { asApiError } from '../../http';
import { useMay } from '../../permissions';
import { navigate } from '../../router';
import { type CourseOffer, sales } from '../../sales/api';
import { byHandHere } from '../../sales/texts';
import { useFeature, useSay } from '../../template';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import { useLoad } from '../../ui/useLoad';
import type { InParts, Paying, Person } from '../api';
import { peopleTexts } from './texts';

const t = peopleTexts.byHand;
const p = peopleTexts.paying;

const useSells = () => [useFeature('sales'), useMay('sales.manage')].every(Boolean);

/**
 * Cómo paga quien entra a mano a un curso por módulos. Solo lo elige quien lleva las ventas; sin elegir, se cobra por
 * módulos. Con el curso, también hasta qué cuota pagó. `clear` suelta el comprobante: era de la persona que ya entró.
 */
export function usePaying(
  inParts: InParts | undefined,
  courseId?: string,
): [paying: Paying, fields: ReactNode, receipt: { sending: boolean; clear: () => void }] {
  const say = useSay();
  const asks = useSells() && inParts === 'MODULES';
  const [pick, setPick] = useState('MODULES');
  const [method, setMethod] = useState('CASH');
  const [receipt, setReceipt] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const latest = useRef<File | null>(null);
  const at = asks && courseId ? courseId : null;
  const [offer] = useLoad<CourseOffer | null>(
    (signal) => (at === null ? Promise.resolve(null) : sales.offer(at, signal)),
    at ?? '',
  );
  const upload = async (file: File | null) => {
    latest.current = file;
    setReceipt(null);
    setFailed(null);
    setSending(file !== null);
    if (file === null) return;
    try {
      const { id } = await sales.receipt(file);
      // Si mientras tanto se eligió otro, vale el último
      if (latest.current === file) setReceipt(id);
    } catch (e) {
      const { fields, message } = asApiError(e);
      if (latest.current === file) setFailed(fields.file ?? message);
    }
    if (latest.current === file) setSending(false);
  };
  const clear = () => {
    void upload(null);
    setRound((n) => n + 1);
  };
  if (!asks) return [{}, null, { sending: false, clear }];
  // Todas las cuotas es «todo el curso»
  const parts = offer?.modules?.calendar.slice(0, -1) ?? [];
  const paid = pick.startsWith('U') ? Number(pick.slice(1)) : 0;
  const charge = paid > 0 ? 'UNTIL' : (pick as 'MODULES' | 'PAID' | 'FREE');
  const pays = charge === 'UNTIL' || charge === 'PAID';
  const { MODULES, ...others } = p.options;
  return [
    {
      charge,
      ...(paid > 0 ? { paid } : {}),
      ...(pays ? { method } : {}),
      ...(pays && receipt !== null ? { receipt } : {}),
    },
    <div key="paying" data-saved className="grid gap-3">
      <div className="grid gap-1">
        <Select
          label={p.label}
          options={{
            MODULES,
            ...Object.fromEntries(
              parts.map((part, i) => [`U${String(i + 1)}`, p.until(i + 1, part.opens)]),
            ),
            ...others,
          }}
          value={pick}
          onChange={(e) => setPick(e.target.value)}
        />
        <p className="text-muted" aria-live="polite">
          {say(p.are[charge])}
        </p>
      </div>
      {pays && (
        <>
          <Select
            label={p.method}
            options={byHandHere()}
            value={method}
            onChange={(e) => setMethod(e.target.value)}
          />
          {at !== null && (
            <Field
              key={round}
              label={p.receipt}
              hint={p.receiptHint}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="py-2.5"
              error={failed ?? undefined}
              onChange={(e) => void upload(e.target.files?.[0] ?? null)}
            />
          )}
          <p role="status" className={receipt === null ? 'text-muted' : 'text-ok font-semibold'}>
            {sending ? p.receiptSending : receipt !== null && p.receiptReady}
          </p>
        </>
      )}
    </div>,
    { sending, clear },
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
  const [paying, fields, receipt] = usePaying(inParts, courseId);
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
              disabled={receipt.sending}
              onClick={() => {
                setKnown(true);
                setAsked(null);
                asked.run(paying);
                receipt.clear();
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
