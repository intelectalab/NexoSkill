import { useRef, useState } from 'react';

import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type DayNote, type DaySheet, kinder } from './api';
import { Choice } from './Choice';
import { texts } from './texts';

const t = texts.day;

/** La pestaña «Agenda del día» de un curso de kinder. */
export function DayAgenda({ courseId }: { courseId: string }) {
  const [day, setDay] = useState<string | null>(null);
  const [sheet, error, setSheet] = useLoad(
    (signal) => kinder.day(courseId, day, signal),
    `${courseId}/${day ?? ''}`,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const send = useRef(false);
  const form = useSubmit(async () => {
    if (sheet === null) return;
    setNotice(null);
    const before = sheet.sent_at !== null;
    setSheet(await kinder.saveDay(courseId, sheet, send.current));
    setNotice(before ? t.changed : send.current ? t.sentNow : t.saved);
  });
  const mark = (s: DaySheet, id: string, change: Partial<DayNote>) =>
    setSheet({ ...s, students: s.students.map((c) => (c.id === id ? { ...c, ...change } : c)) });
  const problem = form.message ?? Object.values(form.fields)[0];

  return (
    <Loaded value={sheet} error={error}>
      {(s) => (
        <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
          <p>{t.detail}</p>
          <div className="max-w-xs">
            <Field
              label={t.day}
              type="date"
              max={s.today}
              value={day ?? s.day}
              onChange={(e) => {
                setNotice(null);
                if (e.target.value !== '') setDay(e.target.value);
              }}
            />
          </div>
          {s.sent_at !== null && (
            <p className="bg-soft rounded-xl px-4 py-3">{t.sent(s.sent_at)}</p>
          )}
          {s.absent > 0 && <p className="text-muted">{t.absent(s.absent)}</p>}
          {s.students.length === 0 ? (
            <p className="text-lg">{t.empty}</p>
          ) : (
            <>
              <ul className="border-line bg-surface divide-line divide-y rounded-2xl border">
                {s.students.map((c) => (
                  <li key={c.id} className="grid gap-3 px-4 py-4 sm:px-5">
                    <h3 className="text-lg font-bold break-words">{c.name}</h3>
                    <div className="flex flex-wrap gap-x-8 gap-y-3">
                      <Choice
                        label={texts.labels.ate}
                        name={`${c.id}-ate`}
                        options={texts.ate}
                        value={c.ate}
                        onChange={(ate) => mark(s, c.id, { ate })}
                      />
                      <Choice
                        label={texts.labels.rested}
                        name={`${c.id}-rested`}
                        options={texts.rested}
                        value={c.rested ? 'yes' : 'no'}
                        onChange={(v) => mark(s, c.id, { rested: v === 'yes' })}
                      />
                      <Choice
                        label={texts.labels.mood}
                        name={`${c.id}-mood`}
                        options={texts.mood}
                        value={c.mood}
                        onChange={(mood) => mark(s, c.id, { mood })}
                      />
                    </div>
                    <Field
                      label={t.note(c.name)}
                      maxLength={300}
                      value={c.note}
                      onChange={(e) => mark(s, c.id, { note: e.target.value })}
                    />
                  </li>
                ))}
              </ul>
              {problem && <Notice>{problem}</Notice>}
              <p role="status" className={notice ? 'text-ok font-semibold' : 'sr-only'}>
                {notice}
              </p>
              <div className="flex flex-wrap gap-3">
                {s.sent_at === null && (
                  <Button type="submit" disabled={form.busy} onClick={() => (send.current = true)}>
                    {t.send}
                  </Button>
                )}
                <Button
                  type="submit"
                  look={s.sent_at === null ? 'plain' : 'main'}
                  disabled={form.busy}
                  onClick={() => (send.current = false)}
                >
                  {t.save}
                </Button>
              </div>
            </>
          )}
        </form>
      )}
    </Loaded>
  );
}
