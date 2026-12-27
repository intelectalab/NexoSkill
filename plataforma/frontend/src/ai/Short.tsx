import { useContext, useState } from 'react';

import type { ApiError } from '../http';
import { useMay } from '../permissions';
import { navigate } from '../router';
import { TemplateContext } from '../template';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { ai } from './api';
import { texts as t } from './texts';

/** Los compra quien lleva la institución o, en su cuenta personal, el docente. */
export function useBuys(): boolean {
  const { personal = false } = useContext(TemplateContext);
  const manages = useMay('institution.manage');
  return personal || manages;
}
export const goBuy = () => navigate('/plan-y-consumo');

export interface Problem {
  /** Llegó a su máximo del mes, aunque haya saldo. */
  limit: boolean;
  message: string;
  need: number | null;
}
export function problemOf(error: ApiError): Problem | null {
  if (error.code !== 'AI_CREDITS_REQUIRED' && error.code !== 'AI_TEACHER_LIMIT') return null;
  const { need } = (error.body ?? {}) as { need?: unknown };
  return {
    limit: error.code === 'AI_TEACHER_LIMIT',
    message: error.message,
    need: typeof need === 'number' ? need : null,
  };
}

/** Por qué no se puede ahora, y qué hacer. No dice precios: los ve quien compra, en su plan. */
export function Short({ problem, onClose }: { problem: Problem; onClose: () => void }) {
  const buys = useBuys();
  const [asked, setAsked] = useState(false);
  const ask = useSubmit(async () => {
    await ai.askForMore(problem.need);
    setAsked(true);
  });
  return (
    <div role="alert" className="bg-warn-soft grid gap-3 rounded-xl p-4">
      <p className="text-lg font-bold">{problem.limit ? t.overLimit : t.short}</p>
      <p>{problem.message}</p>
      {ask.message && <Notice>{ask.message}</Notice>}
      {asked && <p role="status">{t.askedAdmin}</p>}
      <div className="flex flex-wrap gap-3">
        {buys ? (
          <Button onClick={goBuy}>{t.buy}</Button>
        ) : (
          !asked && (
            <Button disabled={ask.busy} onClick={ask.run}>
              {t.askAdmin}
            </Button>
          )
        )}
        <Button look="plain" onClick={onClose}>
          {t.notNow}
        </Button>
      </div>
    </div>
  );
}
