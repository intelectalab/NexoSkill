import { Check as Tick } from 'lucide-react';
import { useState } from 'react';

import { useSay } from '../../template';
import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { Link } from '../../ui/Link';
import { NumberField } from './controls';
import { texts } from './texts';
import type { StepProps } from './values';

const t = texts.entry;

export function Entry({
  course,
  v,
  set,
  fields,
  onSale,
  byModules,
}: StepProps & {
  /** Null: la institución no vende, o esa persona no lo ve. */
  onSale: boolean | null;
  /** Se vende por módulos: la clave no perdona el pago. */
  byModules: boolean;
}) {
  const say = useSay();
  // Lo que la institución no permite no se ofrece; lo que ya estaba puesto se puede quitar
  const allowed = (way: 'SELF' | 'KEY') => course.ways?.includes(way) !== false;
  const [withKey, setWithKey] = useState(v.enroll_key !== '');
  const row = 'flex min-h-11 items-start gap-3';
  return (
    <>
      <div className="grid gap-2">
        {onSale && (
          <p className={row}>
            <Tick aria-hidden="true" className="text-ok size-6 shrink-0" />
            {t.buys}
          </p>
        )}
        <div className={row}>
          <Tick aria-hidden="true" className="text-ok size-6 shrink-0" />
          <span>
            {t.list}.{' '}
            <Link
              to={`/cursos/${course.id}/participantes`}
              className="text-brand-ink font-semibold"
            >
              {say(t.toList)}
            </Link>
          </span>
        </div>
        {!onSale && (v.self_enroll || allowed('SELF')) && (
          <Check checked={v.self_enroll} onChange={(e) => set({ self_enroll: e.target.checked })}>
            {say(t.free)}
          </Check>
        )}
        {(withKey || allowed('KEY')) && (
          <Check
            checked={withKey}
            onChange={(e) => {
              setWithKey(e.target.checked);
              if (!e.target.checked) set({ enroll_key: '' });
            }}
          >
            {t.withKey}
          </Check>
        )}
        {withKey && (
          <Field
            label={t.key}
            hint={byModules ? `${say(t.keyHint)} ${say(t.keyPays)}` : say(t.keyHint)}
            maxLength={40}
            autoComplete="off"
            value={v.enroll_key}
            onChange={(e) => set({ enroll_key: e.target.value })}
            error={fields.enroll_key}
          />
        )}
      </div>
      <NumberField
        label={t.seats}
        hint={t.seatsHint}
        min={1}
        value={v.seats}
        onChange={(seats) => set({ seats })}
        error={fields.seats}
      />
      {onSale !== null && (
        <p>
          <span className="block font-semibold">{t.seen}</span>
          {[
            v.is_public && t.page,
            onSale
              ? t.catalog
              : (v.self_enroll || !v.is_public) && say(v.self_enroll ? t.open : t.inside),
          ]
            .filter(Boolean)
            .join(' · ')}
          . <span className="text-muted">{t.seenHint}</span>
        </p>
      )}
    </>
  );
}
