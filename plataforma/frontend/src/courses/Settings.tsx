import { X } from 'lucide-react';
import { useState } from 'react';

import { levelNames } from '../theme/levelNames';
import type { Level } from '../theme/palette';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useSubmit } from '../ui/useSubmit';
import { courses, type Draft, type Person } from './api';
import { PersonPicker } from './PersonPicker';
import { texts } from './texts';

const t = texts.settings;

export function Settings({ course, onSaved }: { course: Draft; onSaved: (draft: Draft) => void }) {
  const [title, setTitle] = useState(course.title);
  const [summary, setSummary] = useState(course.summary ?? '');
  const [sequential, setSequential] = useState(course.sequential);
  const [level, setLevel] = useState<Level | ''>(course.level ?? '');
  const [saved, setSaved] = useState(false);
  const [teachers, setTeachers] = useState<Person[]>(course.teachers ?? []);

  const form = useSubmit(async () => {
    onSaved(
      await courses.settings(course.id, { title, summary, sequential, level: level || null }),
    );
    setSaved(true);
  });
  const saveTeachers = (next: Person[]) => {
    setTeachers(next);
    void courses.teachers(
      course.id,
      next.map((p) => p.id),
    );
  };

  return (
    <div className="grid gap-8">
      <form onSubmit={form.onSubmit} className="grid max-w-2xl gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.title}
          value={title}
          maxLength={160}
          onChange={(e) => {
            setTitle(e.target.value);
            setSaved(false);
          }}
          error={form.fields.title}
        />
        <label className="grid gap-1">
          <span className="font-semibold">{t.summary}</span>
          <textarea
            value={summary}
            maxLength={400}
            rows={3}
            onChange={(e) => {
              setSummary(e.target.value);
              setSaved(false);
            }}
            className="border-muted bg-surface rounded-xl border px-4 py-3"
          />
          {form.fields.summary && (
            <span className="text-bad font-semibold">{form.fields.summary}</span>
          )}
        </label>
        <Select
          label={t.level}
          options={{ '': t.sameLevel, ...levelNames }}
          value={level}
          onChange={(e) => {
            setLevel(e.target.value as Level | '');
            setSaved(false);
          }}
          error={form.fields.level}
        />
        <Check
          checked={sequential}
          onChange={(e) => {
            setSequential(e.target.checked);
            setSaved(false);
          }}
        >
          {t.sequential}
        </Check>
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" disabled={form.busy}>
            {texts.save}
          </Button>
          <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
            {saved && t.saved}
          </p>
        </div>
      </form>

      {course.can_choose_teachers && (
        <section className="border-line grid max-w-2xl gap-4 border-t pt-6">
          <h2 className="text-2xl font-bold">{t.teachers}</h2>
          <p className="text-muted">{t.teachersHint}</p>
          {teachers.length === 0 ? (
            <p className="text-muted">{t.noTeachers}</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {teachers.map((p) => (
                <li
                  key={p.id}
                  className="bg-soft flex items-center gap-1 rounded-full py-1 pr-1 pl-4 font-semibold"
                >
                  {p.first_name} {p.last_name}
                  <button
                    type="button"
                    aria-label={`${texts.remove}: ${p.first_name} ${p.last_name}`}
                    onClick={() => saveTeachers(teachers.filter((x) => x.id !== p.id))}
                    className="hover:bg-surface grid size-9 place-items-center rounded-full"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <PersonPicker
            role="TEACHER"
            label={t.searchTeacher}
            exclude={teachers.map((p) => p.id)}
            action={texts.people.addOne}
            onPick={(p) => saveTeachers([...teachers, p])}
          />
        </section>
      )}
    </div>
  );
}
