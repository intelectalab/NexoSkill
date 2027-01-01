import { CircleAlert, Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';

import { fromLocal, toLocal } from '../dates';
import { card } from '../participation/common';
import { categoryPath } from '../questions/categories';
import { numberOrEmpty } from '../questions/kinds/define';
import { QuestionPicker } from '../questions/QuestionPicker';
import { WithFormulas } from '../ui/RichText';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { More } from '../ui/More';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useSubmit } from '../ui/useSubmit';
import {
  type AnswersWhen,
  type Area,
  type AreaLevel,
  type Managed,
  type Mock,
  type MockDraft,
  mocks,
  type Topic,
} from './api';
import { available, blankArea } from './templates';
import { texts } from './texts';
import { useSay } from '../template';

const t = texts.form;
const MOST_AREAS = 12;
/** Desde cuántas categorías conviene buscar. */
const MANY = 8;
/** Lo que queda en «Más opciones»: si algo de ahí está mal, se abre. */
const inside = ['instructions', 'penalty', 'pass', 'opens_at', 'closes_at', 'answers', 'show_rank'];
/** Los que califica un docente: en un simulacro el resultado sale al entregar. */
const REVIEWED = ['essay', 'speak', 'worked_solution'];
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function MockForm({
  data,
  mock,
  start,
  onSaved,
  onClose,
}: {
  data: Managed;
  mock: Mock | null;
  start: MockDraft;
  onSaved: (next: Managed) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [draft, setDraft] = useState<MockDraft>(start);
  // Cada área conserva su lugar en pantalla aunque se quite otra
  const [keys, setKeys] = useState(() => start.areas.map((_, i) => i));
  // Con qué botón se envió. No espera a que la pantalla se vuelva a dibujar
  const publish = useRef(false);
  const set = (change: Partial<MockDraft>) => setDraft((now) => ({ ...now, ...change }));
  const locked = (mock?.taken ?? 0) > 0;
  const live = mock?.status === 'PUBLISHED';
  const form = useSubmit(async () => {
    onSaved(await mocks.save(mock?.id ?? null, draft, publish.current));
  });
  const e = form.fields;

  const setArea = (at: number, change: Partial<Area>) =>
    set({ areas: draft.areas.map((a, i) => (i === at ? { ...a, ...change } : a)) });
  return (
    <form onSubmit={form.onSubmit} noValidate className="grid gap-6">
      <h2 className="text-2xl font-bold break-words">{mock?.title ?? texts.manage.create}</h2>
      {locked && (
        <p className="bg-warn-soft text-warn rounded-xl px-4 py-3 font-semibold">{t.locked}</p>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_20rem]">
        <div className="grid gap-6">
          <section className={card}>
            <Field
              label={t.name}
              hint={t.nameHint}
              value={draft.title}
              maxLength={80}
              onChange={(x) => set({ title: x.target.value })}
              error={e.title}
            />
          </section>

          <section className="grid gap-4">
            <div>
              <h2 className="text-2xl font-bold">{t.areas}</h2>
              <p className="text-muted">{say(t.areasAbout)}</p>
            </div>
            {e.areas && <Notice>{e.areas}</Notice>}
            {draft.areas.map((area, i) => (
              <AreaFields
                key={keys[i]}
                at={i}
                area={area}
                topics={data.topics}
                courseId={draft.course_id}
                locked={locked}
                errors={e}
                onChange={(change) => setArea(i, change)}
                onRemove={
                  draft.areas.length > 1
                    ? () => {
                        set({ areas: draft.areas.filter((_, j) => j !== i) });
                        setKeys(keys.filter((_, j) => j !== i));
                      }
                    : null
                }
              />
            ))}
            {!locked && draft.areas.length < MOST_AREAS && (
              <Button
                look="plain"
                className="justify-self-start"
                onClick={() => {
                  set({
                    areas: [...draft.areas, blankArea({ points: draft.areas.at(-1)?.points ?? 1 })],
                  });
                  setKeys([...keys, Math.max(...keys) + 1]);
                }}
              >
                <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.add}
              </Button>
            )}
          </section>

          <section className={card}>
            <h2 className="text-2xl font-bold">{t.time}</h2>
            <div className="grid items-start gap-5 sm:grid-cols-2">
              <Field
                label={t.minutes}
                type="number"
                min={1}
                max={600}
                value={draft.minutes}
                onChange={(x) => set({ minutes: numberOrEmpty(x.target.value) })}
                error={e.minutes}
              />
              <Select
                label={t.attempts}
                options={{ '1': '1', '2': '2', '3': '3', '5': '5', '': t.unlimited }}
                value={draft.attempts ?? ''}
                onChange={(x) =>
                  set({ attempts: x.target.value === '' ? null : Number(x.target.value) })
                }
                error={e.attempts}
              />
            </div>
            <More
              used={
                start.instructions !== '' || start.opens_at !== null || start.closes_at !== null
              }
              wrong={inside.some((field) => e[field] !== undefined)}
            >
              <TextArea
                label={t.instructions}
                rows={2}
                value={draft.instructions}
                maxLength={300}
                onChange={(x) => set({ instructions: x.target.value })}
                error={e.instructions}
              />
              <h3 className="text-xl font-bold">{t.scoring}</h3>
              <div className="grid items-start gap-5 sm:grid-cols-2">
                <Field
                  label={t.penalty}
                  hint={t.penaltyHint}
                  type="number"
                  min={0}
                  step={0.05}
                  disabled={locked}
                  value={draft.penalty}
                  onChange={(x) => set({ penalty: numberOrEmpty(x.target.value) })}
                  error={e.penalty}
                />
                <Field
                  label={t.pass}
                  hint={t.passHint}
                  type="number"
                  min={0}
                  step={0.5}
                  value={draft.pass ?? ''}
                  onChange={(x) => set({ pass: numberOrEmpty(x.target.value) })}
                  error={e.pass}
                />
              </div>
              <h3 className="text-xl font-bold">{t.dates}</h3>
              <div className="grid items-start gap-5 sm:grid-cols-2">
                <Field
                  label={t.opens}
                  type="datetime-local"
                  value={toLocal(draft.opens_at)}
                  onChange={(x) => set({ opens_at: fromLocal(x.target.value) })}
                  error={e.opens_at}
                />
                <Field
                  label={t.closes}
                  type="datetime-local"
                  value={toLocal(draft.closes_at)}
                  onChange={(x) => set({ closes_at: fromLocal(x.target.value) })}
                  error={e.closes_at}
                />
              </div>
              <h3 className="text-xl font-bold">{t.see}</h3>
              <Select
                label={t.answers}
                options={t.when}
                value={draft.answers}
                onChange={(x) => set({ answers: x.target.value as AnswersWhen })}
                error={e.answers}
              />
              <Check
                checked={draft.show_rank}
                onChange={(x) => set({ show_rank: x.target.checked })}
              >
                {say(t.rank)}
              </Check>
            </More>
          </section>
        </div>

        <aside className={`${card} xl:sticky xl:top-4`}>
          <Summary draft={draft} />
          {form.message && <Notice>{form.message}</Notice>}
          {e.publish && <Notice>{e.publish}</Notice>}
          <div className="grid gap-3">
            {live ? (
              <Button type="submit" disabled={form.busy}>
                {t.save}
              </Button>
            ) : (
              <>
                <Button type="submit" disabled={form.busy} onClick={() => (publish.current = true)}>
                  {t.publish}
                </Button>
                <Button
                  type="submit"
                  look="plain"
                  disabled={form.busy}
                  onClick={() => (publish.current = false)}
                >
                  {t.saveDraft}
                </Button>
              </>
            )}
            <Button look="plain" onClick={onClose}>
              {t.cancel}
            </Button>
          </div>
        </aside>
      </div>
    </form>
  );
}

const countOf = (a: Area) => (a.questions.length > 0 ? a.questions.length : Number(a.count));

/** Lo que saldrá, y lo que conviene mirar. No impide guardar. */
function Summary({ draft: d }: { draft: MockDraft }) {
  const total = d.areas.reduce((sum, a) => sum + countOf(a), 0);
  const max = d.areas.reduce((sum, a) => sum + countOf(a) * Number(a.points), 0);
  const minutes = Number(d.minutes);
  const penalty = Number(d.penalty);
  const w = t.warnings;
  const warnings = [
    total > 0 && minutes > 0 && minutes / total < 0.8 && w.fast(Math.round((60 * minutes) / total)),
    d.areas.some((a) => a.points !== '' && penalty > Number(a.points)) && w.harsh,
    d.answers === 'END' && d.closes_at !== null && w.early,
    d.answers === 'END' &&
      d.attempts !== 1 &&
      d.areas.some((a) => a.questions.length > 0) &&
      w.repeat,
  ].filter((x) => x !== false);
  return (
    <>
      <h2 className="text-2xl font-bold">{t.summary}</h2>
      <div className="grid gap-1">
        <p className="text-lg font-semibold">{texts.facts(total, minutes, max)}</p>
        {total > 0 && minutes > 0 && (
          <p className="text-muted">{t.each(Math.round((10 * minutes) / total) / 10)}</p>
        )}
        <p>{texts.penalty(penalty)}</p>
        {d.pass !== null && d.pass !== '' && <p>{texts.pass(d.pass)}</p>}
      </div>
      {warnings.map((text) => (
        <p key={text} className="text-warn flex items-start gap-2 font-semibold">
          <CircleAlert aria-hidden="true" className="mt-1 size-5 shrink-0" /> {text}
        </p>
      ))}
    </>
  );
}

function AreaFields({
  at,
  area,
  topics,
  courseId,
  locked,
  errors,
  onChange,
  onRemove,
}: {
  at: number;
  area: Area;
  topics: Topic[];
  courseId: string;
  locked: boolean;
  errors: Record<string, string>;
  onChange: (change: Partial<Area>) => void;
  onRemove: (() => void) | null;
}) {
  const [picking, setPicking] = useState(area.questions.length > 0);
  const [search, setSearch] = useState('');
  const error = (field: string) => errors[`areas.${String(at)}.${field}`];
  const wanted = plain(search.trim());
  const shown = topics.filter(
    (x) => area.topics.includes(x.id) || plain(categoryPath(x)).includes(wanted),
  );
  const has = available(topics, area);
  const short = !picking && area.topics.length > 0 && has < Number(area.count);
  return (
    <fieldset disabled={locked} className={`${card} min-w-0`}>
      <legend className="sr-only">{t.area(at + 1)}</legend>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <Field
            label={t.areaName}
            value={area.name}
            maxLength={40}
            onChange={(x) => onChange({ name: x.target.value })}
            error={error('name')}
          />
        </div>
        {onRemove && !locked && (
          <button
            type="button"
            aria-label={t.drop(area.name)}
            onClick={onRemove}
            className="hover:bg-soft grid size-12 place-items-center rounded-full"
          >
            <Trash2 aria-hidden="true" className="size-5" />
          </button>
        )}
      </div>
      <Select
        label={t.source}
        options={t.sources}
        value={picking ? 'PICKED' : 'RANDOM'}
        onChange={(x) => {
          setPicking(x.target.value === 'PICKED');
          onChange({ questions: [] });
        }}
      />
      {picking ? (
        locked ? (
          <ol className="list-decimal pl-6">
            {area.questions.map((q) => (
              <li key={q.id}>
                <WithFormulas text={q.stem} />
              </li>
            ))}
          </ol>
        ) : (
          <QuestionPicker
            courseId={courseId}
            label={t.pick}
            games={false}
            without={REVIEWED}
            max={60}
            picked={area.questions}
            onChange={(questions) => onChange({ questions })}
            error={error('questions') ?? error('topics')}
          />
        )
      ) : (
        <div className="grid gap-2">
          <p className="font-semibold">{t.topics}</p>
          {topics.length > MANY && (
            <Field
              label={t.search}
              type="search"
              value={search}
              onChange={(x) => setSearch(x.target.value)}
              onKeyDown={(x) => {
                if (x.key === 'Enter') x.preventDefault();
              }}
            />
          )}
          <div className="border-line max-h-56 overflow-y-auto rounded-xl border px-4 py-2">
            {shown.length === 0 && <p className="text-muted py-2">{t.noResults}</p>}
            {shown.map((x) => {
              const on = area.topics.includes(x.id);
              return (
                <Check
                  key={x.id}
                  checked={on}
                  onChange={() =>
                    onChange({
                      topics: on ? area.topics.filter((id) => id !== x.id) : [...area.topics, x.id],
                    })
                  }
                >
                  {categoryPath(x)}
                  {x.course && <span className="text-muted"> · {x.course}</span>}
                </Check>
              );
            })}
          </div>
          <p className="text-muted">{t.chosen(area.topics.length)}</p>
          {error('topics') && <p className="text-bad font-semibold">{error('topics')}</p>}
        </div>
      )}
      <div className="grid items-start gap-5 sm:grid-cols-2">
        {!picking && (
          <>
            <div className="grid sm:col-span-2">
              <Select
                label={t.level}
                options={t.levels}
                value={area.level}
                onChange={(x) => onChange({ level: x.target.value as AreaLevel })}
                error={error('level')}
              />
            </div>
            <Field
              label={t.count}
              type="number"
              min={1}
              max={60}
              value={area.count}
              onChange={(x) => onChange({ count: numberOrEmpty(x.target.value) })}
              error={error('count')}
            />
          </>
        )}
        <Field
          label={t.points}
          type="number"
          min={0.25}
          step={0.25}
          value={area.points}
          onChange={(x) => onChange({ points: numberOrEmpty(x.target.value) })}
          error={error('points')}
        />
      </div>
      {!picking && area.topics.length > 0 && !locked && (
        <p role="status" className={short ? 'text-warn font-semibold' : 'text-muted'}>
          {short ? t.short(has, Number(area.count)) : t.available(has)}
        </p>
      )}
    </fieldset>
  );
}
