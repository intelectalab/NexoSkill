import { Field } from '../../ui/Field';
import { More } from '../../ui/More';
import { PhoneField } from '../../ui/PhoneField';
import { Select } from '../../ui/Select';
import type { DocumentType, OwnFieldsPage, PersonInput, Role } from '../api';
import { OwnInputs } from './OwnInputs';
import { texts } from '../texts';

const t = texts.person;

export function PersonFields({
  role,
  staff = false,
  value,
  errors,
  asks,
  onChange,
}: {
  role: Role;
  /** Estudia y además es del personal: su correo no es opcional. */
  staff?: boolean;
  /** Qué pide la institución. Null: todavía no se sabe. */
  asks: OwnFieldsPage | null;
  value: PersonInput;
  errors: Record<string, string>;
  onChange: (value: PersonInput) => void;
}) {
  const field = (name: Exclude<keyof PersonInput, 'own'>) => ({
    value: value[name],
    error: errors[name],
    onChange: (e: { target: { value: string } }) => onChange({ ...value, [name]: e.target.value }),
  });
  const student = role === 'STUDENT';
  const birth = asks?.asks_birth_date !== false;

  return (
    <>
      <Field label={t.firstName} maxLength={80} autoComplete="off" {...field('first_name')} />
      <Field label={t.lastName} maxLength={80} autoComplete="off" {...field('last_name')} />
      {student && birth && <Field label={t.birthDate} type="date" {...field('birth_date')} />}
      <Field
        label={student && !staff ? t.emailOptional : t.email}
        type="email"
        autoComplete="off"
        {...field('email')}
      />
      {student && (
        <Field
          label={t.code}
          hint={t.codeHint}
          maxLength={40}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          {...field('code')}
        />
      )}
      <OwnInputs
        fields={asks?.data ?? []}
        value={value.own}
        errors={errors}
        onChange={(own) => onChange({ ...value, own })}
      />
      <More
        used={value.phone !== '' || value.document_number !== ''}
        wrong={['phone', 'document_type', 'document_number'].some((name) => name in errors)}
      >
        <PhoneField
          label={t.phone}
          autoComplete="off"
          value={value.phone}
          country={value.phone_country}
          error={errors.phone}
          onChange={(next) =>
            onChange({ ...value, phone: next.phone, phone_country: next.country })
          }
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Select
            label={t.documentType}
            options={t.documents}
            value={value.document_type}
            onChange={(e) => onChange({ ...value, document_type: e.target.value as DocumentType })}
            error={errors.document_type}
          />
          <Field
            label={t.documentNumber}
            maxLength={20}
            autoComplete="off"
            {...field('document_number')}
          />
        </div>
        {student && !birth && (
          <Field label={t.birthOptional} type="date" {...field('birth_date')} />
        )}
      </More>
    </>
  );
}
