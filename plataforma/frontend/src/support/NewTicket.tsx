import { Cancel } from '../ui/Cancel';
import { useDeferredValue, useState } from 'react';

import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import type { DeskApi, DeskSetup, Impact } from './api';
import { texts } from './texts';

const t = texts.desk;

/** A nombre de quien preguntó por teléfono o en persona. */
export function NewTicket({
  api,
  setup,
  clients,
  onDone,
  onClose,
}: {
  api: DeskApi;
  setup: DeskSetup;
  clients: { id: string; name: string }[];
  onDone: (id: string) => void;
  onClose: () => void;
}) {
  const [client, setClient] = useState('');
  const [name, setName] = useState('');
  const search = useDeferredValue(name.trim());
  const of = api.platform ? client : search.length > 1 ? search : '';
  const [people] = useLoad((signal) => api.people(of, signal), of);
  const [person, setPerson] = useState('');
  const [subject, setSubject] = useState('');
  const [area, setArea] = useState(setup.areas[0]?.id ?? '');
  const [impact, setImpact] = useState<Impact>('PARTIAL');
  const [body, setBody] = useState('');
  const found = people ?? [];
  const chosen = found.some((p) => p.id === person) ? person : (found[0]?.id ?? '');
  const form = useSubmit(async () => {
    const made = await api.take({
      ...(api.platform && { client }),
      person: chosen,
      subject,
      area_id: area,
      impact,
      body,
    });
    onDone(made.id);
  });
  return (
    <Dialog title={t.new} onClose={onClose} wide>
      <form onSubmit={form.onSubmit} className="grid grid-cols-[minmax(0,1fr)] gap-5" noValidate>
        <p className="text-muted">{t.newAbout}</p>
        {form.message && <Notice>{form.message}</Notice>}
        <div className="grid items-start gap-4 sm:grid-cols-2">
          {api.platform ? (
            <Select
              label={t.client}
              options={{
                '': t.choosePlace,
                ...Object.fromEntries(clients.map((c) => [c.id, c.name])),
              }}
              value={client}
              onChange={(e) => setClient(e.target.value)}
              error={form.fields.client}
            />
          ) : (
            <Field
              label={t.personSearch}
              hint={t.personHint}
              type="search"
              value={name}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              error={found.length === 0 ? form.fields.person : undefined}
            />
          )}
          {found.length > 0 && (
            <Select
              label={t.person}
              options={Object.fromEntries(found.map((p) => [p.id, p.name]))}
              value={chosen}
              onChange={(e) => setPerson(e.target.value)}
              error={form.fields.person}
            />
          )}
        </div>
        <Field
          label={t.subject}
          maxLength={120}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          error={form.fields.subject}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label={t.area}
            options={Object.fromEntries(setup.areas.map((a) => [a.id, a.name]))}
            value={area}
            onChange={(e) => setArea(e.target.value)}
            error={form.fields.area_id}
          />
          <Select
            label={t.impact}
            options={texts.help.impacts}
            value={impact}
            onChange={(e) => setImpact(e.target.value as Impact)}
          />
        </div>
        <TextEditor
          label={t.said}
          hint={t.attach}
          rows={4}
          maxLength={5000}
          value={body}
          onChange={setBody}
          error={form.fields.body}
        />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.create}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
