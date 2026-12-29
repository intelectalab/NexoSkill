import { Cancel } from '../ui/Cancel';
import { useState } from 'react';

import { currentPath, navigate } from '../router';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { readBlocks } from '../ui/text/read';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Brief, type HelpEntry, type Impact, support, type Topic, topics } from './api';
import { texts } from './texts';

const t = texts.help;

const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');

/** Todas las palabras buscadas están en el texto, con o sin tildes. */
export const holds = (text: string, search: string) =>
  plain(search)
    .split(/\s+/)
    .every((word) => plain(text).includes(word));

/** Las preguntas frecuentes que hablan de lo mismo, para no tener que esperar una respuesta. */
export function similar(list: HelpEntry[], text: string): HelpEntry[] {
  const words = plain(text)
    .split(/[^a-z0-9ñ]+/)
    .filter((w) => w.length > 3)
    .map((w) => w.slice(0, 6));
  if (words.length === 0) return [];
  return list
    .map((q) => ({
      q,
      hits: words.filter((w) => plain(`${q.title} ${q.body}`).includes(w)).length,
    }))
    .filter(({ hits }) => hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 2)
    .map(({ q }) => q);
}

/** Un mensaje sin sus imágenes ni archivos: esos no salen de la institución. */
export const wordsOf = (body: string) =>
  readBlocks(body)
    .map((read) => read.source)
    .filter((source) => !/\((?:imagen|dibujo):|\[\[/.test(source))
    .join('\n\n')
    .trim();

/** Pedir ayuda. A su institución se le pregunta por tema; a NexoSkill, a un área. */
export function Ask({
  title = t.ask,
  about,
  administrator,
  raisedFrom,
  said = [],
  from,
  onClose,
}: {
  title?: string;
  about?: string;
  administrator: boolean;
  raisedFrom?: Brief;
  /** Lo que se dijo en el ticket que se eleva, para elegir qué se comparte. */
  said?: string[];
  /** La pantalla en la que estaba antes de venir a pedir ayuda. */
  from?: string;
  onClose: () => void;
}) {
  const [choices, error] = useLoad((signal) => support.choices(signal), 'choices');
  const [subject, setSubject] = useState(raisedFrom?.subject ?? '');
  const [topic, setTopic] = useState<Topic>('COURSES');
  const [area, setArea] = useState('');
  const [impact, setImpact] = useState<Impact>('PARTIAL');
  const [course, setCourse] = useState('');
  const [body, setBody] = useState('');
  // Un mensaje que era solo una imagen no deja nada que compartir
  const told = said.filter((text) => text !== '');
  const [shared, setShared] = useState<number[]>([]);
  const areas = choices?.areas ?? [];
  const form = useSubmit(async () => {
    const chosen = area || areas[0]?.id;
    const made = await support.ask({
      subject,
      body: [body, ...told.filter((_, i) => shared.includes(i)).map((x) => `«${x}»`)]
        .filter((x) => x.trim() !== '')
        .join('\n\n'),
      impact,
      page: from ?? currentPath(),
      ...(administrator && chosen ? { area_id: chosen } : { topic }),
      ...(course && { course_id: course }),
      ...(raisedFrom && { raised_from: raisedFrom.id }),
    });
    navigate(`/ayuda/${made.id}`);
  });
  // Sin ellas se pregunta igual
  const [help] = useLoad(support.help, 'help');
  const answers = raisedFrom ? [] : similar(help ?? [], subject);
  return (
    <Dialog title={title} onClose={onClose} wide>
      <form onSubmit={form.onSubmit} className="grid grid-cols-[minmax(0,1fr)] gap-5" noValidate>
        {about && <p className="text-muted">{about}</p>}
        {(form.message ?? error) && <Notice>{form.message ?? error}</Notice>}
        <Field
          label={t.subject}
          maxLength={120}
          value={subject}
          autoFocus
          onChange={(e) => setSubject(e.target.value)}
          error={form.fields.subject}
        />
        {answers.length > 0 && (
          <div className="bg-soft grid gap-1 rounded-xl p-4">
            <p>{t.maybe}</p>
            {answers.map(({ id, title: question, body: answer }) => (
              <details key={id}>
                <summary className="min-h-9 cursor-pointer font-semibold">{question}</summary>
                <p className="pb-2 break-words whitespace-pre-line">{answer}</p>
              </details>
            ))}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          {administrator ? (
            <Select
              label={t.area}
              options={Object.fromEntries(areas.map((a) => [a.id, a.name]))}
              value={area || (areas[0]?.id ?? '')}
              onChange={(e) => setArea(e.target.value)}
              error={form.fields.area_id}
            />
          ) : (
            <Select
              label={t.topic}
              options={topics}
              value={topic}
              onChange={(e) => setTopic(e.target.value as Topic)}
              error={form.fields.topic}
            />
          )}
          <Select
            label={t.impact}
            options={t.impacts}
            value={impact}
            onChange={(e) => setImpact(e.target.value as Impact)}
            error={form.fields.impact}
          />
          {choices !== null && choices.courses.length > 0 && (
            <Select
              label={t.course}
              options={{
                '': t.noCourse,
                ...Object.fromEntries(choices.courses.map((c) => [c.id, c.title])),
              }}
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              error={form.fields.course_id}
            />
          )}
        </div>
        <TextEditor
          label={t.body}
          hint={t.bodyHint}
          rows={5}
          maxLength={5000}
          value={body}
          onChange={setBody}
          error={form.fields.body}
        />
        {told.length > 0 && (
          <fieldset className="grid gap-1">
            <legend className="font-semibold">{texts.desk.raiseShare}</legend>
            <p className="text-muted text-[0.9375rem]">{texts.desk.raiseShareAbout}</p>
            {told.map((text, i) => (
              <Check
                key={i}
                checked={shared.includes(i)}
                onChange={(e) =>
                  setShared(e.target.checked ? [...shared, i] : shared.filter((x) => x !== i))
                }
              >
                <span className="line-clamp-3 break-words">{text}</span>
              </Check>
            ))}
          </fieldset>
        )}
        <p className="text-muted text-[0.9375rem]">{t.sees}</p>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy || choices === null}>
            {t.send}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
