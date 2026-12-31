import { FileDiff } from 'lucide-react';

import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { More } from '../../ui/More';
import { work } from '../workTexts';
import { type Chip, define, removeAt, replaceAt, under } from './define';
import { type Example, Examples } from './Examples';
import { PartNote } from './mistakes';
import { Rows } from './rows';

const t = work.docs;

interface Row {
  field: string;
  left: string;
  right: string;
  same: boolean;
  why: string;
}
interface Content {
  left: string;
  right: string;
  rows: Row[];
}
interface Prompt {
  left: string;
  right: string;
  rows: (Chip & { left: string; right: string })[];
}
const blank: Row = { field: '', left: '', right: '', same: false, why: '' };
const row = (field: string, left: string, right = left, why = '', same = false): Row => ({
  field,
  left,
  right,
  same,
  why,
});
const none: Content = { left: '', right: '', rows: [blank, blank, blank] };
const customs: Content = {
  left: 'Factura comercial',
  right: 'Declaración de aduana',
  rows: [
    row('Importador', 'Comercial Andina SAC', 'COMERCIAL ANDINA S.A.C.', '', true),
    row('Mercancía', 'Zapatillas de lona'),
    row('Cantidad', '1 200 pares'),
    row(
      'Peso neto',
      '1 860 kg',
      '1 680 kg',
      'Hay dos cifras cambiadas de lugar. Con un peso distinto, la aduana detiene la carga.',
    ),
    row('País de origen', 'Vietnam'),
    row('Valor', 'US$ 14 400.00'),
  ],
};
const examples: Example<Content>[] = [
  {
    name: 'Comercio exterior',
    stem: 'Compara la factura con la declaración de aduana. ¿Cuadran?',
    hint: 'Lee las cifras de a una, no de un vistazo.',
    explanation: 'El peso neto no coincide: 1 860 kg en la factura y 1 680 kg en la declaración.',
    content: customs,
  },
  {
    name: 'Salud',
    stem: 'Antes de dar el medicamento, compara la indicación con la etiqueta. ¿Cuadran?',
    hint: 'Revisa paciente, medicamento, dosis, vía y hora.',
    explanation: 'La dosis de la etiqueta es diez veces mayor. No se administra: se consulta.',
    content: {
      left: 'Indicación médica',
      right: 'Etiqueta',
      rows: [
        row('Paciente', 'Rosa Quispe, cama 12'),
        row('Medicamento', 'Morfina'),
        row('Dosis', '2.5 mg', '25 mg', 'Falta el punto decimal: es diez veces la dosis indicada.'),
        row('Vía', 'Endovenosa', 'EV', '', true),
        row('Hora', '08:00'),
      ],
    },
  },
  {
    name: 'Compras',
    stem: 'Compara la orden de compra con la factura del proveedor. ¿Cuadran?',
    hint: 'Mira también el precio de cada unidad.',
    explanation: 'Se pidió a S/ 18.50 y se facturó a S/ 19.50. Se reclama antes de pagar.',
    content: {
      left: 'Orden de compra',
      right: 'Factura',
      rows: [
        row('Proveedor', 'Papelera del Sur EIRL'),
        row('Producto', 'Papel A4, 75 g'),
        row('Cantidad', '200 paquetes'),
        row('Precio por paquete', 'S/ 18.50', 'S/ 19.50', 'Cobran un sol más de lo pactado.'),
        row('Entrega', 'Almacén central'),
      ],
    },
  },
  {
    name: 'Recursos humanos',
    stem: 'Compara la boleta de pago con el contrato. ¿Cuadran?',
    hint: 'Pueden estar bien los dos.',
    explanation: 'Cuadran: «jornada completa» y «48 horas» dicen lo mismo.',
    content: {
      left: 'Contrato',
      right: 'Boleta de pago',
      rows: [
        row('Trabajador', 'Luis Ramos Díaz'),
        row('Cargo', 'Asistente contable'),
        row('Sueldo', 'S/ 2 400.00'),
        row('Jornada', '48 horas a la semana', 'Jornada completa (48 h)', '', true),
      ],
    },
  },
];

export const compareDocs = define<
  Content,
  Prompt,
  { matches: boolean; fields: string[] },
  { fields: string[] }
>({
  name: 'Cotejar dos documentos',
  detail: 'Decir si cuadran y, si no, en qué campo fallan',
  icon: FileDiff,
  empty: none,
  stemHint: 'Por ejemplo: «Compara la factura con la guía. ¿Cuadran?».',
  sample: {
    stem: 'Compara la factura con la declaración de aduana. ¿Cuadran?',
    hint: 'Lee las cifras de a una, no de un vistazo.',
    explanation: 'El peso neto no coincide: 1 860 kg en la factura y 1 680 kg en la declaración.',
    content: customs,
  },
  Form: ({ value, onChange, errors, onStem }) => (
    <>
      <Examples list={examples} value={value} start={[none]} onChange={onChange} onStem={onStem} />
      <div className="grid items-start gap-3 sm:grid-cols-2">
        {(['left', 'right'] as const).map((side) => (
          <Field
            key={side}
            label={t[side]}
            value={value[side]}
            maxLength={80}
            onChange={(e) => onChange({ ...value, [side]: e.target.value })}
            error={errors[side]}
          />
        ))}
      </div>
      <Rows
        label={t.label}
        hint={t.hint}
        error={errors.rows}
        count={value.rows.length}
        min={2}
        max={15}
        add={t.add}
        onAdd={() => onChange({ ...value, rows: [...value.rows, blank] })}
        onRemove={(i) => onChange({ ...value, rows: removeAt(value.rows, i) })}
      >
        {(i) => {
          const now = value.rows[i] ?? blank;
          const mine = under(errors, `rows.${String(i)}.`);
          const set = (change: Partial<Row>) =>
            onChange({ ...value, rows: replaceAt(value.rows, i, { ...now, ...change }) });
          const differs = now.left.trim() !== now.right.trim();
          return (
            <>
              <Field
                label={t.field(i + 1)}
                value={now.field}
                maxLength={80}
                onChange={(e) => set({ field: e.target.value })}
                error={mine.field}
              />
              <div className="grid items-start gap-3 sm:grid-cols-2">
                {(['left', 'right'] as const).map((side) => (
                  <Field
                    key={side}
                    label={value[side] || t[side]}
                    aria-label={t.says(value[side] || t[side], i + 1)}
                    value={now[side]}
                    maxLength={200}
                    onChange={(e) => set({ [side]: e.target.value })}
                    error={mine[side]}
                  />
                ))}
              </div>
              {differs && (
                <>
                  <Check
                    checked={now.same}
                    hint={t.sameHint}
                    onChange={(e) => set({ same: e.target.checked })}
                  >
                    {t.same}
                  </Check>
                  <More title={work.why} used={now.why !== ''} wrong={'why' in mine}>
                    <Field
                      label={work.why}
                      hint={work.whyHint}
                      value={now.why}
                      maxLength={500}
                      onChange={(e) => set({ why: e.target.value })}
                      error={mine.why}
                    />
                  </More>
                </>
              )}
            </>
          );
        }}
      </Rows>
    </>
  ),
  Answer: ({ prompt, value, onChange, disabled, notes }) => {
    const fields = value?.fields ?? [];
    const cell = (doc: string, text: string) => (
      <span className="min-w-0 break-words hyphens-auto">
        <span className="sr-only">{doc}: </span>
        {text === '' ? <span className="text-muted">{t.empty}</span> : text}
      </span>
    );
    return (
      <div className="grid gap-4">
        {!disabled && <p className="text-muted">{t.mark}</p>}
        <div className="border-line overflow-hidden rounded-xl border-2">
          <div
            aria-hidden="true"
            className="bg-soft grid grid-cols-2 gap-3 px-3 py-2 text-[0.9375rem] font-bold sm:px-4 sm:text-base"
          >
            <span className="min-w-0 break-words hyphens-auto">{prompt.left}</span>
            <span className="min-w-0 break-words hyphens-auto">{prompt.right}</span>
          </div>
          <ul>
            {prompt.rows.map((r) => (
              <li key={r.id} className="border-line grid gap-1 border-t px-3 py-2 sm:px-4">
                <div className="flex flex-wrap items-start justify-between gap-x-3">
                  <p className="text-muted min-w-0 pt-0.5 break-words">{r.text}</p>
                  <Check
                    checked={fields.includes(r.id)}
                    disabled={disabled}
                    aria-label={t.fails(r.text)}
                    onChange={(e) =>
                      onChange({
                        matches: false,
                        fields: e.target.checked
                          ? [...fields, r.id]
                          : fields.filter((id) => id !== r.id),
                      })
                    }
                  >
                    {t.failsShort}
                  </Check>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:text-lg">
                  {cell(prompt.left, r.left)}
                  {cell(prompt.right, r.right)}
                </div>
                <PartNote text={notes?.[r.id]} />
              </li>
            ))}
          </ul>
        </div>
        <Check
          checked={value?.matches ?? false}
          disabled={disabled}
          onChange={(e) => onChange({ matches: e.target.checked, fields: [] })}
        >
          <strong>{t.yes}</strong>
        </Check>
      </div>
    );
  },
  ready: (_, value) => value.matches || value.fields.length > 0,
  Solution: ({ prompt, solution }) =>
    solution.fields.length === 0 ? (
      <p className="font-semibold">{t.allMatch}</p>
    ) : (
      <div>
        <p>{t.fieldsAre}</p>
        <ul className="list-disc pl-6">
          {prompt.rows
            .filter((r) => solution.fields.includes(r.id))
            .map((r) => (
              <li key={r.id}>
                <strong>{r.text}</strong>: {r.left || t.empty} / {r.right || t.empty}
              </li>
            ))}
        </ul>
      </div>
    ),
});
