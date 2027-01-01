import type { Lock } from '../courses/api';
import { hrefOf, navigate } from '../router';
import { Link } from '../ui/Link';
import { texts } from './moduleTexts';
import { payPath } from './texts';

const t = texts.learn;
type ModuleLock = Extract<Lock, { reason: 'MODULE' }>;

/** Lo que paga quien estudia, y todavía no pagó ni avisó que pagó. */
export const isMineToPay = (lock: Lock | null | undefined): lock is ModuleLock =>
  lock?.reason === 'MODULE' && !lock.company && !lock.paid && !lock.review;

/** Dónde se paga esa cuota, y no la lista. En línea, directo al cobro. */
const placeOf = ({ order, online }: ModuleLock) =>
  order == null ? '/catalogo/compras' : online ? payPath(order) : `/catalogo/compras/${order}`;

export function goToPay(lock: ModuleLock) {
  // La página de pago se carga entera
  if (lock.online && lock.order) location.assign(hrefOf(placeOf(lock)));
  else navigate(placeOf(lock));
}

const look =
  'rounded-button bg-brand text-on-brand inline-flex min-h-12 items-center justify-self-start px-5 font-semibold no-underline hover:brightness-110';

/** El botón con el importe: lleva a pagar esa cuota. */
export function PayButton({ lock, of }: { lock: ModuleLock; of: string }) {
  const label = t.pay(lock.amount);
  const to = placeOf(lock);
  return lock.online && lock.order ? (
    <a href={hrefOf(to)} aria-label={`${label}: ${of}`} className={look}>
      {label}
    </a>
  ) : (
    <Link to={to} aria-label={`${label}: ${of}`} className={look}>
      {label}
    </Link>
  );
}

/** Qué cuota falta, cuánto es, que se abre al pagarla y hasta cuándo hay plazo. */
export function ModuleToPay({
  lock,
  more,
  of,
}: {
  lock: ModuleLock;
  more: string;
  of: string | null;
}) {
  const title = lock.company ? '' : t.title(lock);
  return (
    <div className="grid gap-2 py-2">
      {title && <p className="text-lg font-bold">{title}</p>}
      <p>
        {lock.company ? t.company(lock) : t.detail(lock)}
        {more}
      </p>
      {of !== null && isMineToPay(lock) && <PayButton lock={lock} of={of} />}
    </div>
  );
}
