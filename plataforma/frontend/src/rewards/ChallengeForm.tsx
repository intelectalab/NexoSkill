import { Cancel } from '../ui/Cancel';
import { useState } from 'react';

import type { Level } from '../questions/api';
import { numberOrEmpty } from '../questions/kinds/define';
import { texts as questionTexts } from '../questions/texts';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { More } from '../ui/More';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useSubmit } from '../ui/useSubmit';
import { type Challenge, type Look, type Managed, rewards } from './api';
import { MedalPicker } from './Medal';
import { texts } from './texts';

const t = texts.form;
const MOST = 4;
/** Desde cuántos temas conviene buscar. */
const MANY = 8;
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const levels = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [String(n), texts.level(n)]));
const orNull = (value: number | '') => (value === '' ? null : value);

export function ChallengeForm({
  data,
  challenge,
  onSaved,
  onClose,
}: {
  data: Managed;
  challenge: Challenge | null;
  onSaved: (next: Managed) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(challenge?.title ?? '');
  const [description, setDescription] = useState(challenge?.description ?? '');
  const [topics, setTopics] = useState<string[]>(challenge?.topic_ids ?? []);
  const [level, setLevel] = useState<Level>(challenge?.level ?? 1);
  const [questions, setQuestions] = useState<number | ''>(challenge?.questions ?? 5);
  const [goal, setGoal] = useState<number | ''>(challenge?.goal ?? 80);
  const [minutes, setMinutes] = useState<number | ''>(challenge?.minutes ?? '');
  const [points, setPoints] = useState<number | ''>(challenge?.points ?? 50);
  const [badge, setBadge] = useState<Look>(
    challenge?.badge ?? { name: '', drawing: 'trophy', color: 1 },
  );
  const [search, setSearch] = useState('');
  const form = useSubmit(async () => {
    onSaved(
      await rewards.saveChallenge(challenge?.id ?? null, {
        title,
        description,
        topic_ids: topics,
        level,
        questions: orNull(questions),
        goal: orNull(goal),
        minutes: orNull(minutes),
        points: orNull(points),
        // Sin nombre propio, la insignia lleva el del reto
        badge: {
          name: badge.name.trim() || title.trim().slice(0, 40),
          drawing: badge.drawing,
          color: badge.color,
        },
      }),
    );
  });
  const e = form.fields;
  const topicError = Object.entries(e).find(([key]) => key.startsWith('topic_ids'))?.[1];

  const available = data.topics
    .filter((x) => topics.includes(x.id))
    .reduce((sum, x) => sum + (x.counts[level] ?? 0), 0);
  const wanted = plain(search.trim());
  // Lo elegido no desaparece al buscar
  const shown = data.topics.filter(
    (x) =>
      topics.includes(x.id) || plain(`${x.title} ${x.unit} ${x.course ?? ''}`).includes(wanted),
  );

  return (
    <Dialog wide title={challenge?.title ?? texts.manage.createChallenge} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        <Field
          label={t.name}
          value={title}
          maxLength={50}
          onChange={(x) => setTitle(x.target.value)}
          error={e.title}
        />
        <fieldset className="grid gap-2">
          <legend className="mb-1 font-semibold">{t.topics}</legend>
          {data.topics.length > MANY && (
            <Field
              label={t.search}
              type="search"
              value={search}
              onChange={(x) => setSearch(x.target.value)}
            />
          )}
          <div className="border-line max-h-64 overflow-y-auto rounded-xl border px-4 py-2">
            {shown.length === 0 && <p className="text-muted py-2">{t.noResults}</p>}
            {shown.map((x) => {
              const on = topics.includes(x.id);
              return (
                <Check
                  key={x.id}
                  checked={on}
                  disabled={!on && topics.length >= MOST}
                  onChange={() =>
                    setTopics(on ? topics.filter((id) => id !== x.id) : [...topics, x.id])
                  }
                >
                  {x.title}{' '}
                  <span className="text-muted">
                    {[x.unit, x.course].filter(Boolean).join(' · ')}
                  </span>
                </Check>
              );
            })}
          </div>
          {topicError && <p className="text-bad font-semibold">{topicError}</p>}
        </fieldset>
        {(data.without_level ?? 0) > 0 && (
          <p className="text-muted">{questionTexts.withoutLevel(data.without_level ?? 0)}</p>
        )}
        {topics.length > 0 && (
          <p
            role="status"
            className={available < Number(questions) ? 'text-warn font-semibold' : 'text-muted'}
          >
            {available < Number(questions)
              ? t.short(available, Number(questions))
              : t.available(available)}
          </p>
        )}
        <Field
          label={t.goal}
          type="number"
          min={10}
          max={100}
          value={goal}
          onChange={(x) => setGoal(numberOrEmpty(x.target.value))}
          error={e.goal}
        />
        <More
          used={
            challenge !== null &&
            (challenge.description !== '' || challenge.level !== 1 || challenge.minutes !== null)
          }
          wrong={Object.keys(e).some((key) =>
            /^(description|level|questions|minutes|points|badge)/.test(key),
          )}
        >
          <Field
            label={t.description}
            value={description}
            maxLength={120}
            onChange={(x) => setDescription(x.target.value)}
            error={e.description}
          />
          <div className="grid items-start gap-5 sm:grid-cols-2">
            <Select
              label={t.level}
              options={levels}
              value={level}
              onChange={(x) => setLevel(Number(x.target.value) as Level)}
              error={e.level}
            />
            <Field
              label={t.questions}
              hint={t.questionsHint}
              type="number"
              min={3}
              max={20}
              value={questions}
              onChange={(x) => setQuestions(numberOrEmpty(x.target.value))}
              error={e.questions}
            />
          </div>
          <div className="grid items-start gap-5 sm:grid-cols-2">
            <Field
              label={t.minutes}
              hint={t.minutesHint}
              type="number"
              min={1}
              max={60}
              value={minutes}
              onChange={(x) => setMinutes(numberOrEmpty(x.target.value))}
              error={e.minutes}
            />
            <Field
              label={t.points}
              type="number"
              min={0}
              max={500}
              value={points}
              onChange={(x) => setPoints(numberOrEmpty(x.target.value))}
              error={e.points}
            />
          </div>
          <section className="grid gap-4">
            <h3 className="text-xl font-bold">{t.badge}</h3>
            <Field
              label={t.badgeName}
              hint={t.badgeNameHint}
              value={badge.name}
              maxLength={40}
              onChange={(x) => setBadge({ ...badge, name: x.target.value })}
              error={e['badge.name']}
            />
            <MedalPicker look={badge} onChange={(next) => setBadge({ ...badge, ...next })} />
          </section>
        </More>
        {form.message && <Notice>{form.message}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.save}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
