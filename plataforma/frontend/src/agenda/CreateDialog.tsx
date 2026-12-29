import { Cancel } from '../ui/Cancel';
import { useState } from 'react';

import { fromLocal, toLocal } from '../dates';
import type { Role } from '../institution/api';
import { useMay } from '../permissions';
import { navigate } from '../router';
import { useFeature, useSay } from '../template';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { More } from '../ui/More';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { agenda, type Entry, type EventAudience, type ItemKind } from './api';
import { texts } from './texts';

const t = texts.create;
type Kind = ItemKind | 'EVENT' | 'REMINDER';

const audiences: Record<Role, EventAudience[]> = {
  STUDENT: ['PERSONAL'],
  PARENT: [],
  TEACHER: ['COURSE', 'PERSONAL'],
  COORDINATOR: ['ALL', 'STAFF', 'COURSE', 'PERSONAL'],
};
const isItem = (kind: Kind): kind is ItemKind => kind !== 'EVENT' && kind !== 'REMINDER';

/** Crear algo en un día, o cambiar un evento. Lo de un curso queda en su borrador. */
export function CreateDialog({
  role,
  day,
  entry,
  copy = false,
  onSaved,
  onClose,
}: {
  role: Role;
  day: string;
  /** El evento que se cambia o se duplica. */
  entry: Entry | null;
  copy?: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  const say = useSay();
  const editing = entry !== null && !copy;
  const courses = useMay('courses.edit');
  const exams = useMay('exams.manage');
  const mocks = useFeature('mocks');
  const staff = role === 'TEACHER' || role === 'COORDINATOR';
  const kinds: Kind[] = [
    ...(staff && courses ? (['TASK', 'QUIZ', 'LIVE'] as const) : []),
    ...(staff && exams && mocks ? (['MOCK'] as const) : []),
    'EVENT',
    'REMINDER',
  ];
  const [kind, setKind] = useState<Kind>(
    entry?.kind === 'REMINDER' ? 'REMINDER' : entry ? 'EVENT' : (kinds[0] ?? 'EVENT'),
  );
  const [places, error] = useLoad(
    (signal) => (staff ? agenda.places(signal) : Promise.resolve([])),
    'places',
  );
  const [title, setTitle] = useState(entry?.title ?? '');
  const [text, setText] = useState(entry?.note ?? '');
  const [url, setUrl] = useState(entry?.url ?? '');
  const [opens, setOpens] = useState(entry ? toLocal(entry.at) : `${day}T08:00`);
  const [closes, setCloses] = useState(`${day}T23:59`);
  const [minutes, setMinutes] = useState(String(entry?.minutes ?? 60));
  const [weekly, setWeekly] = useState(false);
  const [times, setTimes] = useState('4');
  const [audience, setAudience] = useState<EventAudience>(
    entry?.event?.audience ?? audiences[role][0] ?? 'PERSONAL',
  );
  const [chosen, setCourse] = useState(entry?.course?.id ?? '');
  const [section, setSection] = useState('');

  const item = isItem(kind);
  const open = (places ?? []).filter((p) => (kind === 'MOCK' || !item ? true : p.mode !== 'MOCKS'));
  const place = open.find((p) => p.id === chosen) ?? open[0];
  const module = place?.sections.find((s) => s.id === section) ?? place?.sections.at(-1);
  const inCourse = item || (kind === 'EVENT' && audience === 'COURSE');
  const lasts = kind === 'LIVE' || kind === 'MOCK' || kind === 'EVENT';
  const spans = kind === 'TASK' || kind === 'QUIZ' || kind === 'MOCK';
  const weeks = weekly && !editing && kind !== 'MOCK' ? Number(times) : 1;

  const save = async (complete: boolean) => {
    if (!isItem(kind)) {
      const who = kind === 'REMINDER' ? 'PERSONAL' : audience;
      await agenda.save(editing ? (entry.event?.id ?? null) : null, {
        kind,
        title,
        note: text,
        starts_at: fromLocal(opens),
        minutes: kind === 'EVENT' ? Number(minutes) : 30,
        url: kind === 'EVENT' ? url : '',
        audience: who,
        course_id: who === 'COURSE' ? (place?.id ?? null) : null,
        times: weeks,
      });
      return onSaved();
    }
    const { id } = await agenda.create({
      type: kind,
      title,
      course_id: place?.id ?? '',
      section_id: kind === 'MOCK' ? null : (module?.id ?? null),
      opens_at: fromLocal(opens),
      closes_at: spans ? fromLocal(closes) : null,
      minutes: lasts ? Number(minutes) : 60,
      url,
      text,
      times: weeks,
    });
    onSaved();
    if (!complete || !place) return;
    navigate(`/cursos/${place.id}${kind === 'MOCK' ? '/evaluaciones/simulacros' : ''}`, {
      open: `${kind === 'MOCK' ? 'mock' : 'item'}:${id}`,
    });
  };
  const plain = useSubmit(() => save(false));
  const full = useSubmit(() => save(true));
  const last = Object.keys(full.fields).length > 0 || full.message !== null ? full : plain;
  const e = last.fields;
  const busy = plain.busy || full.busy;
  const start = (send: typeof plain) => {
    // Que no queden a la vista los errores del otro botón
    plain.clear();
    full.clear();
    send.run();
  };

  return (
    <Dialog wide title={editing ? `${t.edit}: ${entry.title}` : t.title} onClose={onClose}>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          if (!busy) start(plain);
        }}
        className="grid gap-5"
        noValidate
      >
        {!editing && (
          <fieldset>
            <legend className="sr-only">{t.what}</legend>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {kinds.map((k) => (
                <label
                  key={k}
                  className="border-line has-checked:border-brand-ink has-checked:bg-soft has-focus-visible:outline-brand-ink flex min-h-12 cursor-pointer items-center rounded-xl border-2 px-3 font-semibold has-focus-visible:outline-3"
                >
                  <input
                    type="radio"
                    name="kind"
                    className="sr-only"
                    checked={kind === k}
                    onChange={() => setKind(k)}
                  />
                  {t.kinds[k]}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {last.message && <Notice>{last.message}</Notice>}
        <Loaded value={places} error={error}>
          {() =>
            inCourse && !place ? (
              <p className="text-warn font-semibold">{say(t.noCourses)}</p>
            ) : (
              <>
                <div className="grid items-start gap-4 sm:grid-cols-2">
                  <Field
                    label={t.name}
                    value={title}
                    maxLength={kind === 'MOCK' ? 80 : 160}
                    onChange={(ev) => setTitle(ev.target.value)}
                    error={e.title}
                  />
                  {kind === 'EVENT' && audiences[role].length > 1 && (
                    <Select
                      label={t.who}
                      options={Object.fromEntries(
                        audiences[role].map((a) => [a, say(texts.calendar.who[a])]),
                      )}
                      value={audience}
                      onChange={(ev) => setAudience(ev.target.value as EventAudience)}
                      error={e.audience}
                    />
                  )}
                  {inCourse && (
                    <Select
                      label={say(t.course)}
                      options={Object.fromEntries(open.map((p) => [p.id, p.title]))}
                      value={place?.id ?? ''}
                      onChange={(ev) => setCourse(ev.target.value)}
                      error={e.course_id}
                    />
                  )}
                  {item && kind !== 'MOCK' && (place?.sections.length ?? 0) > 0 && (
                    <Select
                      label={t.module}
                      options={Object.fromEntries(
                        (place?.sections ?? []).map((s) => [s.id, s.title]),
                      )}
                      value={module?.id ?? ''}
                      onChange={(ev) => setSection(ev.target.value)}
                      error={e.section_id}
                    />
                  )}
                  <Field
                    label={spans ? t.opens : t.at}
                    type="datetime-local"
                    value={opens}
                    onChange={(ev) => setOpens(ev.target.value)}
                    error={e.opens_at ?? e.starts_at}
                  />
                  {spans && (
                    <Field
                      label={t.closes}
                      type="datetime-local"
                      value={closes}
                      onChange={(ev) => setCloses(ev.target.value)}
                      error={e.closes_at ?? e.due_at}
                    />
                  )}
                  {lasts && (
                    <Field
                      label={kind === 'MOCK' ? t.examMinutes : t.minutes}
                      inputMode="numeric"
                      value={minutes}
                      onChange={(ev) => setMinutes(ev.target.value)}
                      error={e.minutes}
                    />
                  )}
                  {kind === 'LIVE' && (
                    <Field
                      label={t.url}
                      type="url"
                      value={url}
                      onChange={(ev) => setUrl(ev.target.value)}
                      error={e.url}
                    />
                  )}
                </div>
                {kind !== 'MOCK' && (
                  <More
                    key={kind}
                    used={editing && (text !== '' || url !== '')}
                    wrong={Boolean(e.times ?? e.text ?? e.note ?? (kind === 'EVENT' && e.url))}
                  >
                    <div className="grid items-start gap-4 sm:grid-cols-2">
                      {kind === 'EVENT' && (
                        <Field
                          label={t.eventUrl}
                          type="url"
                          value={url}
                          onChange={(ev) => setUrl(ev.target.value)}
                          error={e.url}
                        />
                      )}
                      {!editing && (
                        <Select
                          label={t.repeats}
                          options={t.repeat}
                          value={weekly ? 'weekly' : 'no'}
                          onChange={(ev) => setWeekly(ev.target.value === 'weekly')}
                        />
                      )}
                      {!editing && weekly && (
                        <Field
                          label={t.times}
                          type="number"
                          min={2}
                          max={40}
                          value={times}
                          onChange={(ev) => setTimes(ev.target.value)}
                          error={e.times}
                        />
                      )}
                    </div>
                    {(kind === 'TASK' || kind === 'LIVE' || kind === 'EVENT') && (
                      <TextEditor
                        label={t.text}
                        value={text}
                        onChange={setText}
                        maxLength={kind === 'EVENT' ? 4000 : 20000}
                        error={e.text ?? e.note}
                      />
                    )}
                  </More>
                )}
                {item && <p className="text-muted">{say(t.draft)}</p>}
                {kind === 'REMINDER' && <p className="text-muted">{t.remind}</p>}
              </>
            )
          }
        </Loaded>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={busy || (inCourse && !place)}>
            {editing ? t.save : t.create}
          </Button>
          {item && weeks === 1 && (
            <Button look="plain" disabled={busy || !place} onClick={() => start(full)}>
              {t.complete}
            </Button>
          )}
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
