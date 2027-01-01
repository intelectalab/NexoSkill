import { ListChecks, Siren } from 'lucide-react';

import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { plain } from '../../ui/plain';
import { WithFormulas } from '../../ui/RichText';
import { work } from '../workTexts';
import { type Chip, define, removeAt, replaceAt, textOf } from './define';
import { type Example, Examples } from './Examples';
import { PartNote } from './mistakes';
import { SortList } from './ordering';
import { moved, Rows } from './rows';

interface Sequence {
  sequence: string[];
}

interface Step {
  text: string;
  critical: boolean;
  why: string;
}
interface Steps {
  steps: Step[];
  extras: string[];
}
const s = work.steps;
const step = (text: string, why = ''): Step => ({ text, critical: why !== '', why });
const noStep = step('');
const lockout: Steps = {
  steps: [
    step('Avisar a los afectados y parar la máquina'),
    step('Cortar todas las fuentes de energía'),
    step('Poner el candado y la tarjeta'),
    step(
      'Comprobar que no quedó energía',
      'Un condensador o una línea con presión pueden soltar energía aunque el interruptor esté cortado. Sin comprobarlo, nadie mete la mano.',
    ),
    step('Hacer la reparación'),
  ],
  extras: ['Dejar el candado puesto y encender para probar'],
};
const noSteps: Steps = { steps: [noStep, noStep, noStep], extras: [] };
const stepExamples: Example<Steps>[] = [
  {
    name: 'Industria',
    stem: 'Vas a reparar una máquina. Ordena los pasos del bloqueo y etiquetado.',
    hint: 'Cortar la energía no asegura que ya no quede.',
    explanation: 'Se avisa, se corta, se bloquea, se comprueba y recién entonces se repara.',
    content: lockout,
  },
  {
    name: 'Salud',
    stem: 'Ordena cómo te retiras el equipo de protección al salir de una zona contaminada.',
    hint: 'Primero sale lo más contaminado.',
    explanation:
      'Los guantes son lo más contaminado y salen primero. La mascarilla sale fuera de la zona.',
    content: {
      steps: [
        step('Retirar los guantes'),
        step('Retirar la bata, enrollándola hacia adentro'),
        step('Salir de la zona contaminada'),
        step(
          'Retirar la mascarilla, solo por las tiras',
          'Si te la quitas antes de salir, respiras el aire de la zona contaminada.',
        ),
        step('Lavarse las manos'),
      ],
      extras: [],
    },
  },
  {
    name: 'Software',
    stem: 'Vas a cambiar la base de datos en producción. Ordena los pasos.',
    hint: 'Piensa qué harías si algo sale mal a la mitad.',
    explanation: 'Con un respaldo comprobado se puede volver atrás; sin él, no.',
    content: {
      steps: [
        step('Avisar el corte a los usuarios'),
        step(
          'Hacer el respaldo y comprobar que se puede restaurar',
          'Un respaldo que nunca se probó puede no servir justo cuando se necesita.',
        ),
        step('Aplicar el cambio'),
        step('Revisar que todo funciona'),
        step('Avisar que el servicio volvió'),
      ],
      extras: ['Borrar el respaldo anterior antes de empezar'],
    },
  },
  {
    name: 'Caja y comercio',
    stem: 'Ordena los pasos para cerrar la caja del día.',
    hint: 'Contar viene antes de mirar cuánto debería haber.',
    explanation: 'Se cuenta sin conocer el total del sistema, se compara y se deja firmado.',
    content: {
      steps: [
        step('Cerrar la atención en esa caja'),
        step(
          'Contar el efectivo sin mirar el total del sistema',
          'Quien ya sabe el total tiende a contar hasta que le salga: así no se descubre un faltante.',
        ),
        step('Comparar lo contado con el sistema'),
        step('Anotar la diferencia y su motivo'),
        step('Firmar y guardar el dinero'),
      ],
      extras: [],
    },
  },
];

export const criticalOrder = define<
  Steps,
  { items: Chip[]; spare: boolean },
  Sequence,
  Sequence & { critical: string[] }
>({
  name: 'Procedimiento con paso crítico',
  detail: 'Ordenar los pasos; fallar en uno crítico anula la pregunta',
  icon: ListChecks,
  empty: noSteps,
  stemHint: 'Di qué se va a hacer: «Ordena los pasos para…».',
  sample: {
    stem: 'Vas a reparar una máquina. Ordena los pasos del bloqueo y etiquetado.',
    hint: 'Cortar la energía no asegura que ya no quede.',
    explanation: 'Se avisa, se corta, se bloquea, se comprueba y recién entonces se repara.',
    content: lockout,
  },
  Form: ({ value, onChange, errors, onStem }) => {
    const { steps, extras } = value;
    return (
      <>
        <Examples
          list={stepExamples}
          value={value}
          start={[noSteps]}
          onChange={onChange}
          onStem={onStem}
        />
        <Rows
          label={s.label}
          hint={s.hint}
          error={errors.steps}
          count={steps.length}
          min={3}
          max={10}
          add={s.add}
          onAdd={() => onChange({ ...value, steps: [...steps, noStep] })}
          onRemove={(i) => onChange({ ...value, steps: removeAt(steps, i) })}
          onMove={(from, to) => onChange({ ...value, steps: moved(steps, from, to) })}
        >
          {(i) => {
            const row = steps[i] ?? noStep;
            const set = (change: Partial<Step>) =>
              onChange({ ...value, steps: replaceAt(steps, i, { ...row, ...change }) });
            return (
              <>
                <Field
                  label={s.step(i + 1)}
                  value={row.text}
                  maxLength={300}
                  onChange={(e) => set({ text: e.target.value })}
                  error={errors[`steps.${String(i)}.text`]}
                />
                <Check
                  checked={row.critical}
                  aria-label={`${s.critical}: ${s.step(i + 1)}`}
                  onChange={(e) => set({ critical: e.target.checked })}
                >
                  {s.critical}
                </Check>
                {row.critical && (
                  <Field
                    label={s.why}
                    hint={s.whyHint}
                    value={row.why}
                    maxLength={500}
                    onChange={(e) => set({ why: e.target.value })}
                    error={errors[`steps.${String(i)}.why`]}
                  />
                )}
              </>
            );
          }}
        </Rows>
        <Spares
          label={s.extras}
          hint={s.extrasHint}
          add={s.addExtra}
          one={s.extra}
          max={4}
          maxLength={300}
          value={extras}
          onChange={(next) => onChange({ ...value, extras: next })}
          errors={errors}
        />
      </>
    );
  },
  Answer: ({ prompt, value, onChange, disabled, notes }) => {
    const sequence = value?.sequence ?? prompt.items.map((c) => c.id);
    const out = prompt.items.filter((c) => !sequence.includes(c.id));
    return (
      <div className="grid gap-3">
        {!disabled && (
          <p className="text-muted">
            {s.rule} {prompt.spare && s.spare}
          </p>
        )}
        <SortList
          items={prompt.items}
          sequence={sequence}
          onChange={(next) => onChange({ sequence: next })}
          disabled={disabled}
          notes={notes}
          onLeave={
            prompt.spare
              ? (id) => onChange({ sequence: sequence.filter((one) => one !== id) })
              : undefined
          }
        />
        {out.length > 0 && (
          <div className="bg-soft grid gap-2 rounded-2xl p-4">
            <p className="font-semibold">{s.out}</p>
            <ul className="grid gap-2">
              {out.map((c) => (
                <li key={c.id} className="grid gap-2">
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={s.back(plain(c.text))}
                    onClick={() => onChange({ sequence: [...sequence, c.id] })}
                    className="border-muted bg-surface min-h-12 justify-self-start rounded-xl border-2 px-4 py-2 text-left break-words"
                  >
                    <WithFormulas text={c.text} />
                  </button>
                  <PartNote text={notes?.[c.id]} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  },
  start: (prompt) => ({ sequence: prompt.items.map((c) => c.id) }),
  ready: (_, value) => value.sequence.length > 0,
  Solution: ({ prompt, solution }) => (
    <ol className="grid list-decimal gap-1 pl-6">
      {solution.sequence.map((id) => (
        <li key={id}>
          <WithFormulas text={textOf(prompt.items, id)} />{' '}
          {solution.critical.includes(id) && (
            <strong className="bg-warn-soft rounded-full px-2 whitespace-nowrap">
              {s.isCritical}
            </strong>
          )}
        </li>
      ))}
    </ol>
  ),
});

/** Una lista corta de textos que sobran: pasos o nombres de más. */
export function Spares({
  value,
  onChange,
  errors,
  one,
  max,
  maxLength,
  ...rows
}: {
  label: string;
  hint: string;
  add: string;
  one: (n: number) => string;
  max: number;
  maxLength: number;
  value: string[];
  onChange: (next: string[]) => void;
  errors: Record<string, string>;
}) {
  return (
    <Rows
      {...rows}
      error={errors.extras}
      count={value.length}
      min={0}
      max={max}
      onAdd={() => onChange([...value, ''])}
      onRemove={(i) => onChange(removeAt(value, i))}
    >
      {(i) => (
        <Field
          label={one(i + 1)}
          value={value[i] ?? ''}
          maxLength={maxLength}
          onChange={(e) => onChange(replaceAt(value, i, e.target.value))}
          error={errors[`extras.${String(i)}`]}
        />
      )}
    </Rows>
  );
}

interface Case {
  text: string;
  why: string;
}
interface Cases {
  cases: Case[];
}
const c = work.cases;
const one = (text: string, why = ''): Case => ({ text, why });
const noCases: Cases = { cases: [one(''), one(''), one('')] };
const tickets: Cases = {
  cases: [
    one(
      'Nadie puede facturar: el sistema de ventas no abre',
      'Detiene a toda la empresa y cada minuto cuesta ventas.',
    ),
    one(
      'Un área entera se quedó sin internet',
      'Para a varias personas, pero la empresa sigue vendiendo.',
    ),
    one('La impresora de una oficina no imprime', 'Hay otra impresora: puede esperar unas horas.'),
    one('Alguien pide un segundo monitor', 'Es una mejora, no una falla.'),
  ],
};
const caseExamples: Example<Cases>[] = [
  {
    name: 'Soporte',
    stem: 'Llegan estos pedidos al mismo tiempo. Ordénalos según cuál atiendes primero.',
    hint: 'Mira a cuántas personas detiene cada uno.',
    explanation: 'Primero lo que detiene a más gente y no tiene otra salida.',
    content: tickets,
  },
  {
    name: 'Salud',
    stem: 'Cuatro personas llegan a emergencia a la vez. Ordénalas según a quién se atiende primero.',
    hint: 'Respirar va antes que todo lo demás.',
    explanation:
      'Se atiende según el riesgo de vida, no según quién llegó antes ni quién se queja más.',
    content: {
      cases: [
        one('No puede respirar bien y tiene los labios azules', 'Sin oxígeno hay minutos.'),
        one('Dolor fuerte en el pecho desde hace media hora', 'Puede ser un infarto.'),
        one('Fractura del antebrazo, sin herida', 'Duele, pero no corre riesgo su vida.'),
        one('Dolor de garganta desde ayer', 'Puede esperar o ir a consulta.'),
      ],
    },
  },
  {
    name: 'Pagos',
    stem: 'No alcanza para pagar todo hoy. Ordena estos pagos según su urgencia.',
    hint: 'Mira qué pasa si cada uno se paga mañana.',
    explanation: 'Primero lo que no se puede deshacer si se atrasa; al final, lo que aún no vence.',
    content: {
      cases: [
        one('Planilla de los trabajadores, que vence hoy', 'Es una obligación con las personas.'),
        one('Impuesto que vence hoy', 'Desde mañana genera multa e intereses.'),
        one(
          'Proveedor principal, vencido hace 3 días',
          'Puede cortar la entrega, pero acepta hablar.',
        ),
        one('Publicidad que vence en 20 días', 'Todavía no vence.'),
      ],
    },
  },
];

export const priorityOrder = define<Cases, { items: Chip[] }, Sequence, Sequence>({
  name: 'Ordenar por prioridad',
  detail: 'Decidir qué se atiende primero; acertar el primero vale más',
  icon: Siren,
  empty: noCases,
  stemHint: 'Cuenta la situación y di qué va primero.',
  sample: {
    stem: 'Llegan estos pedidos al mismo tiempo. Ordénalos según cuál atiendes primero.',
    hint: 'Mira a cuántas personas detiene cada uno.',
    explanation: 'Primero lo que detiene a más gente y no tiene otra salida.',
    content: tickets,
  },
  Form: ({ value, onChange, errors, onStem }) => {
    const { cases } = value;
    return (
      <>
        <Examples
          list={caseExamples}
          value={value}
          start={[noCases]}
          onChange={onChange}
          onStem={onStem}
        />
        <Rows
          label={c.label}
          hint={c.hint}
          error={errors.cases}
          count={cases.length}
          min={3}
          max={8}
          add={c.add}
          onAdd={() => onChange({ cases: [...cases, one('')] })}
          onRemove={(i) => onChange({ cases: removeAt(cases, i) })}
          onMove={(from, to) => onChange({ cases: moved(cases, from, to) })}
        >
          {(i) => {
            const row = cases[i] ?? one('');
            const set = (change: Partial<Case>) =>
              onChange({ cases: replaceAt(cases, i, { ...row, ...change }) });
            return (
              <>
                <Field
                  label={c.item(i + 1)}
                  value={row.text}
                  maxLength={500}
                  onChange={(e) => set({ text: e.target.value })}
                  error={errors[`cases.${String(i)}.text`]}
                />
                <Field
                  label={c.why}
                  hint={c.whyHint}
                  value={row.why}
                  maxLength={500}
                  onChange={(e) => set({ why: e.target.value })}
                  error={errors[`cases.${String(i)}.why`]}
                />
              </>
            );
          }}
        </Rows>
      </>
    );
  },
  Answer: ({ prompt, value, onChange, disabled, notes }) => (
    <div className="grid gap-3">
      {!disabled && <p className="text-muted">{c.rule}</p>}
      <SortList
        items={prompt.items}
        sequence={value?.sequence ?? prompt.items.map((x) => x.id)}
        onChange={(sequence) => onChange({ sequence })}
        disabled={disabled}
        notes={notes}
      />
    </div>
  ),
  start: (prompt) => ({ sequence: prompt.items.map((x) => x.id) }),
  ready: () => true,
  Solution: ({ prompt, solution }) => (
    <ol className="list-decimal pl-6">
      {solution.sequence.map((id) => (
        <li key={id}>
          <WithFormulas text={textOf(prompt.items, id)} />
        </li>
      ))}
    </ol>
  ),
});
