import { Cancel } from '../ui/Cancel';
import { useState } from 'react';

import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { More } from '../ui/More';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextEditor } from '../ui/TextEditor';
import { useSubmit } from '../ui/useSubmit';
import { type Bank, questions, type Topic } from './api';
import { branchOf, categoryOptions } from './categories';
import { texts } from './texts';

const t = texts.topics;

/** Una categoría del banco. En el código se llama «topic». */
export function TopicForm({
  bank,
  topic,
  inside = null,
  onSaved,
  onClose,
}: {
  bank: Bank;
  topic: Topic | null;
  /** Dentro de cuál empieza una nueva. */
  inside?: string | null;
  onSaved: (bank: Bank, topicId: string) => void;
  onClose: () => void;
}) {
  const [parent, setParent] = useState(topic ? (topic.parent ?? '') : (inside ?? ''));
  const [title, setTitle] = useState(topic?.title ?? '');
  const [concept, setConcept] = useState(topic?.concept ?? '');
  const [before, setBefore] = useState<string[]>(topic?.before ?? []);
  const own = topic ? branchOf(bank.topics, topic.id) : [];
  const others = bank.topics.filter((other) => !own.includes(other.id));

  const form = useSubmit(async () => {
    const input = { parent: parent || null, title, concept, before };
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
          label={t.title}
          hint={t.titleHint}
          value={title}
          maxLength={150}
          onChange={(e) => setTitle(e.target.value)}
          error={form.fields.title}
        />
        {others.length > 0 && (
          <Select
            label={t.parent}
            hint={t.parentHint}
            options={{ '': t.noParent, ...categoryOptions(others, { counts: false }) }}
            value={parent}
            onChange={(e) => setParent(e.target.value)}
            error={form.fields.parent}
          />
        )}
        {/* Con el nombre basta: lo opcional espera cerrado, salvo que ya tenga algo */}
        <More used={concept !== '' || before.length > 0} wrong={form.fields.before !== undefined}>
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
              <p className="text-muted">{t.beforeHint}</p>
              {form.fields.before && <p className="text-bad font-semibold">{form.fields.before}</p>}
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
                    {other.path ?? other.title}
                  </Check>
                ))}
              </div>
            </fieldset>
          )}
        </More>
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
