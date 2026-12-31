import { briefDay } from '../dates';
import { Tag } from '../participation/common';
import { money, type PlanPart } from './api';
import { texts as t } from './moduleTexts';

const cell = 'border-line border-b py-2.5 pr-2 align-top last:pr-0 sm:pr-3';

/** Qué se paga, cuándo y qué abre cada pago. Los montos y las fechas los calcula el servidor. */
export function PlanTable({
  parts,
  total,
  checks = false,
}: {
  parts: PlanPart[];
  total: string | null;
  /** Para quien lo configura: señala la cuota que no abre nada. Quien compra no lo ve. */
  checks?: boolean;
}) {
  return (
    <div className="grid gap-3 overflow-x-auto">
      <table className="w-full text-left text-[0.9375rem]">
        <thead className="text-muted">
          <tr>
            {t.columns.map((name) => (
              <th key={name} scope="col" className={`${cell} font-semibold`}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {parts.map(({ part, due_on, amount, opens }) => (
            <tr key={part}>
              <th
                scope="row"
                className={`${cell} sm:whitespace-nowrap ${part === 0 ? 'font-bold' : 'font-normal'}`}
              >
                {t.partName(part)}
              </th>
              <td className={`${cell} sm:whitespace-nowrap`}>{briefDay(due_on)}</td>
              <td className={`${cell} whitespace-nowrap tabular-nums`}>{money(amount)}</td>
              <td className={`${cell} break-words`}>
                {opens.length > 0
                  ? opens.join(', ')
                  : checks && part > 0 && <Tag warn>{t.nothingNew}</Tag>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {total !== null && <p className="font-bold">{t.total(money(total))}</p>}
    </div>
  );
}

/** Lo que se debe saber antes de pagar. */
export function PlanRules({
  plan,
}: {
  plan: {
    in_order: boolean;
    opens_unpaid: boolean;
    paid_certificate: boolean;
    may_advance?: boolean;
  };
}) {
  return (
    <ul className="text-muted grid gap-1 text-[0.9375rem]">
      {plan.in_order && <li>{t.rules.inOrder}</li>}
      {plan.may_advance === false && <li>{t.rules.pace}</li>}
      {!plan.opens_unpaid && <li>{t.rules.waits}</li>}
      {plan.paid_certificate && <li>{t.rules.certificate}</li>}
    </ul>
  );
}
