import { Cancel } from '../ui/Cancel';
import { useState } from 'react';

import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { TextEditor } from '../ui/TextEditor';
import { useSubmit } from '../ui/useSubmit';
import { type Bank, questions, type Topic } from './api';
import { texts } from './texts';

const t = texts.topics;

export function TopicForm({
  bank,
  topic,
  onSaved,
  onClose,
}: {
  bank: Bank;
  topic: Topic | null;
  onSaved: (bank: Bank, topicId: string) => void;
  onClose: () => void;
}) {
  const [unit, setUnit] = useState(topic?.unit ?? bank.topics.at(-1)?.unit ?? '');
  const [title, setTitle] = useState(topic?.title ?? '');
  const [concept, setConcept] = useState(topic?.concept ?? '');
  const [before, setBefore] = useState<string[]>(topic?.before ?? []);
  const others = bank.topics.filter((other) => other.id !== topic?.id);

  const form = useSubmit(async () => {
    const input = { unit, title, concept, before };
    if (topic) onSaved(await questions.updateTopic(topic.id, input), topic.id);
    else {
      const { data, topic_id } = await questions.addTopic(bank.id, input);
      onSaved(data, topic_id);
    }
  });

  return (
    <Dialog title={topic ? t.edit : t.create} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.unit}
          hint={t.unitHint}
          value={unit}
          maxLength={150}
          list="materias"
          onChange={(e) => setUnit(e.target.value)}
          error={form.fields.unit}
        />
        <datalist id="materias">
          {[...new Set(bank.topics.map((x) => x.unit))].map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <Field
          label={t.title}
          value={title}
          maxLength={150}
          onChange={(e) => setTitle(e.target.value)}
          error={form.fields.title}
        />
        {/* Con el nombre basta: lo opcional espera cerrado, salvo que ya tenga algo */}
        <details
          className="border-line rounded-xl border px-4"
          open={
            concept !== '' || before.length > 0 || form.fields.before !== undefined || undefined
          }
        >
          <summary className="min-h-11 cursor-pointer content-center font-semibold">
            {t.more}
          </summary>
          <div className="grid gap-5 pt-2 pb-4">
            <TextEditor
              size="question"
              label={t.concept}
              hint={t.conceptHint}
              rows={4}
              maxLength={10000}
              value={concept}
              onChange={setConcept}
              error={form.fields.concept}
            />
            {others.length > 0 && (
              <fieldset className="grid gap-1">
                <legend className="mb-1 font-semibold">{t.before}</legend>
                {form.fields.before && (
                  <p className="text-bad font-semibold">{form.fields.before}</p>
                )}
                <div className="border-line max-h-56 overflow-y-auto rounded-xl border px-4 py-2">
                  {others.map((other) => (
                    <Check
                      key={other.id}
                      checked={before.includes(other.id)}
                      onChange={(e) =>
                        setBefore(
                          e.target.checked
                            ? [...before, other.id]
                            : before.filter((id) => id !== other.id),
                        )
                      }
                    >
                      {other.title} <span className="text-muted">· {other.unit}</span>
                    </Check>
                  ))}
                </div>
              </fieldset>
            )}
          </div>
        </details>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {texts.save}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
