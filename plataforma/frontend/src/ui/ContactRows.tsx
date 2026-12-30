import { Plus, Trash2 } from 'lucide-react';

import { country } from '../countries';
import { Button } from './Button';
import { Field } from './Field';
import { IconButton } from './IconButton';
import { PhoneField } from './PhoneField';

export interface ContactRow {
  name: string;
  job: string;
  email: string;
  phone: string;
  /** De qué país es el teléfono. Sin él, el de siempre. */
  phone_country?: string;
}
const t = {
  add: 'Agregar un contacto',
  name: 'Nombre y apellidos',
  job: 'Cargo (opcional)',
  email: 'Correo (opcional)',
  phone: 'Teléfono (opcional)',
  remove: (name: string) => `Quitar a ${name || 'este contacto'}`,
};
const blank: ContactRow = { name: '', job: '', email: '', phone: '' };

/** Con quiénes se habla en una empresa, cada uno con su cargo. */
export function ContactRows({
  title,
  detail,
  rows,
  errors,
  onChange,
}: {
  title: string;
  detail: string;
  rows: ContactRow[];
  /** Por `contacts.0.name`. */
  errors: Record<string, string>;
  onChange: (rows: ContactRow[]) => void;
}) {
  return (
    <fieldset className="grid gap-3">
      <legend className="font-semibold">{title}</legend>
      <p className="text-muted">{detail}</p>
      {rows.map((row, i) => {
        const set = (next: Partial<ContactRow>) =>
          onChange(rows.map((r, at) => (at === i ? { ...r, ...next } : r)));
        const field = (name: 'name' | 'job' | 'email', maxLength: number, type = 'text') => (
          <Field
            label={t[name]}
            type={type}
            maxLength={maxLength}
            autoComplete="off"
            value={row[name]}
            error={errors[`contacts.${String(i)}.${name}`]}
            onChange={(e) => set({ [name]: e.target.value })}
          />
        );
        return (
          <div key={i} className="border-line grid gap-3 rounded-xl border p-3 sm:grid-cols-2">
            {field('name', 120)}
            {field('job', 80)}
            {field('email', 254, 'email')}
            <PhoneField
              label={t.phone}
              value={row.phone}
              country={row.phone_country ?? country()}
              error={errors[`contacts.${String(i)}.phone`]}
              onChange={(next) => set({ phone: next.phone, phone_country: next.country })}
            />
            <div className="sm:col-span-2">
              <IconButton
                icon={Trash2}
                label={t.remove(row.name)}
                onClick={() => onChange(rows.filter((_, at) => at !== i))}
              />
            </div>
          </div>
        );
      })}
      {rows.length < 10 && (
        <Button
          look="plain"
          className="justify-self-start"
          onClick={() => onChange([...rows, blank])}
        >
          <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.add}
        </Button>
      )}
    </fieldset>
  );
}
