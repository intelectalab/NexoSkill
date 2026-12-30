import { useState } from 'react';

import { request } from '../http';
import { money } from '../money';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useSubmit } from '../ui/useSubmit';
import type { Offer } from './api';
import { CourseScope, type ScopeCategory } from './CourseScope';

const t = {
  title: 'Cambiar varios precios',
  about:
    'Sube o baja en un porcentaje los precios de los cursos que elijas. Antes de cambiar nada ves cómo quedan. Lo que ya se vendió no cambia.',
  percent: 'Cuánto suben, en %',
  percentHint: 'Por ejemplo 12.5. Para bajarlos, con un menos: -10.',
  round: 'Redondear a',
  rounds: {
    '0': 'Como salga',
    '100': 'Enteros',
    '1000': 'Decenas',
    '10000': 'Centenas',
    '100000': 'Millares',
  },
  scope: 'Qué cursos',
  all: 'Si no eliges ninguno, cambian todos los que tienen precio.',
  see: 'Ver cómo quedan',
  none: 'Ninguno de esos cursos tiene precio.',
  before: 'Ahora',
  after: 'Queda',
  course: 'Curso',
  apply: (n: number) => (n === 1 ? 'Cambiar 1 precio' : `Cambiar ${String(n)} precios`),
  back: 'Cambiar el porcentaje',
};
interface Change {
  id: string;
  title: string;
  before: string;
  after: string;
}

/** Subir los precios de una vez: primero se ve, después se cambia. */
export function RaisePrices({
  offers,
  categories,
  onDone,
  onClose,
}: {
  offers: Offer[];
  categories: ScopeCategory[];
  onDone: () => void;
  onClose: () => void;
}) {
  const [percent, setPercent] = useState('');
  const [round, setRound] = useState('100');
  const [scope, setScope] = useState<{ courses: string[]; categories: string[] }>({
    courses: [],
    categories: [],
  });
  const [seen, setSeen] = useState<Change[] | null>(null);
  const body = { percent: percent.trim().replace(',', '.'), round: Number(round), ...scope };
  const look = useSubmit(async () => {
    const { data } = await request<{ data: Change[] }>('POST', '/sales/prices', {
      body: { ...body, apply: false },
    });
    setSeen(data);
  });
  const change = useSubmit(async () => {
    await request('POST', '/sales/prices', { body: { ...body, apply: true } });
    onDone();
  });
  const cell = 'border-line border-t px-3 py-2';
  return (
    <Dialog title={t.title} wide onClose={onClose}>
      {seen === null ? (
        <form onSubmit={look.onSubmit} noValidate className="grid gap-5">
          <p>{t.about}</p>
          {look.message && <Notice>{look.message}</Notice>}
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Field
              label={t.percent}
              hint={t.percentHint}
              inputMode="decimal"
              maxLength={7}
              value={percent}
              error={look.fields.percent}
              onChange={(e) => setPercent(e.target.value)}
            />
            <Select
              label={t.round}
              options={t.rounds}
              value={round}
              onChange={(e) => setRound(e.target.value)}
            />
          </div>
          <p className="text-muted">{t.all}</p>
          <CourseScope
            legend={t.scope}
            courses={offers.filter((o) => o.price !== null)}
            categories={categories}
            value={scope}
            grows={false}
            error={look.fields.courses}
            onChange={setScope}
          />
          <Button type="submit" className="justify-self-start" disabled={look.busy}>
            {t.see}
          </Button>
        </form>
      ) : (
        <div className="grid gap-5">
          {(change.message ?? change.fields.percent) && (
            <Notice>{change.message ?? change.fields.percent}</Notice>
          )}
          {seen.length === 0 ? (
            <p>{t.none}</p>
          ) : (
            <div className="border-line max-h-[50dvh] overflow-auto rounded-xl border">
              <table className="w-full text-left">
                <thead>
                  <tr className="text-muted">
                    <th className="px-3 py-2">{t.course}</th>
                    <th className="px-3 py-2 text-right max-sm:hidden">{t.before}</th>
                    <th className="px-3 py-2 text-right">{t.after}</th>
                  </tr>
                </thead>
                <tbody>
                  {seen.map((one) => (
                    <tr key={one.id}>
                      <th scope="row" className={`${cell} font-normal break-words`}>
                        {one.title}
                        <span className="text-muted block sm:hidden">
                          {t.before}: {money(one.before)}
                        </span>
                      </th>
                      <td className={`${cell} text-muted text-right tabular-nums max-sm:hidden`}>
                        {money(one.before)}
                      </td>
                      <td className={`${cell} text-right font-bold tabular-nums`}>
                        {money(one.after)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            {seen.length > 0 && (
              <Button disabled={change.busy} onClick={change.run}>
                {t.apply(seen.length)}
              </Button>
            )}
            <Button look="plain" onClick={() => setSeen(null)}>
              {t.back}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
