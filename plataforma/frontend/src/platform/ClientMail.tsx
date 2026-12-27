import { useState } from 'react';

import { Form } from '../leads/Form';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useSubmit } from '../ui/useSubmit';
import { type ClientCard, clientsApi } from './clientsApi';
import { clientsTexts, letter, type Template } from './clientsTexts';

const t = clientsTexts.mail;

/** Un correo con el texto ya puesto. Se corrige antes de enviarlo. */
export function ClientMail({
  client,
  template,
  onSent,
  onClose,
}: {
  client: ClientCard;
  template: Template;
  onSent: (next: ClientCard) => void;
  onClose: () => void;
}) {
  const people = [
    ...client.administrators,
    ...client.contacts.flatMap((c) => (c.email ? [{ name: c.name, email: c.email }] : [])),
  ].filter((p, i, all) => all.findIndex((x) => x.email === p.email) === i);
  const nameOf = (email: string) => people.find((p) => p.email === email)?.name ?? '';
  const [which, setWhich] = useState(template);
  const [to, setTo] = useState(people[0]?.email ?? '');
  const [text, setText] = useState(() => letter(template, client, people[0]?.name ?? ''));
  const form = useSubmit(async () => onSent(await clientsApi.mail(client.id, { to, ...text })));
  if (people.length === 0)
    return (
      <Dialog title={t.title(client.name)} onClose={onClose}>
        <p>{t.nobody}</p>
      </Dialog>
    );
  // Solo se vuelve a escribir lo que nadie corrigió
  const again = (next: Template, person: string) => {
    const was = letter(which, client, nameOf(to));
    if (next !== which || (was.body === text.body && was.subject === text.subject))
      setText(letter(next, client, nameOf(person)));
    setWhich(next);
    setTo(person);
  };
  return (
    <Form title={t.title(client.name)} action={t.send} form={form} wide onClose={onClose}>
      <div className="grid gap-5 sm:grid-cols-2">
        <Select
          label={t.template}
          options={t.names}
          value={which}
          onChange={(e) => again(e.target.value as Template, to)}
        />
        <Select
          label={t.to}
          options={Object.fromEntries(people.map((p) => [p.email, `${p.name}, ${p.email}`]))}
          value={to}
          error={form.fields.to}
          onChange={(e) => again(which, e.target.value)}
        />
      </div>
      <Field
        label={t.subject}
        value={text.subject}
        maxLength={150}
        error={form.fields.subject}
        onChange={(e) => setText({ ...text, subject: e.target.value })}
      />
      <TextArea
        label={t.body}
        rows={9}
        value={text.body}
        maxLength={3500}
        hint={t.about}
        error={form.fields.body}
        onChange={(e) => setText({ ...text, body: e.target.value })}
      />
    </Form>
  );
}
