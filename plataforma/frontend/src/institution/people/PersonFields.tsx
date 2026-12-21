import { Field } from '../../ui/Field';
import type { PersonInput, Role } from '../api';
import { texts } from '../texts';

const t = texts.person;

export function PersonFields({
  role,
  value,
  errors,
  onChange,
}: {
  role: Role;
  value: PersonInput;
  errors: Record<string, string>;
  onChange: (value: PersonInput) => void;
}) {
  const field = (name: keyof PersonInput) => ({
    value: value[name],
    error: errors[name],
    onChange: (e: { target: { value: string } }) => onChange({ ...value, [name]: e.target.value }),
  });
  const student = role === 'STUDENT';

  return (
    <>
      <Field label={t.firstName} maxLength={80} autoComplete="off" {...field('first_name')} />
      <Field label={t.lastName} maxLength={80} autoComplete="off" {...field('last_name')} />
      {student && <Field label={t.birthDate} type="date" {...field('birth_date')} />}
      <Field
        label={student ? t.emailOptional : t.email}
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
    </>
  );
}
