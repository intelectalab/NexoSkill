import { X } from 'lucide-react';
import { useState } from 'react';

import { fromLocal, toLocal } from '../../dates';
import { useFeature, useSay } from '../../template';
import { levelOfStudents } from '../../theme/level';
import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { More } from '../../ui/More';
import { Notice } from '../../ui/Notice';
import { Select } from '../../ui/Select';
import { courses, type Draft, type Person } from '../api';
import { asApiError } from '../../http';
import { PersonPicker } from '../PersonPicker';
import { texts as common } from '../texts';
import { NumberField, Options, Pair } from './controls';
import { texts } from './texts';
import { type Gate, PASS, type StepProps, type Values } from './values';

const t = texts.study;
type How = keyof typeof t.how;

export function Study({
  course,
  v,
  set,
  fields,
  onSaved,
  byPay,
  onByPay,
}: StepProps & {
  /** El curso se vende por módulos; null: aquí no se puede. */
  byPay: boolean | null;
  onByPay: () => void;
}) {
  const say = useSay();
  const [how, setHow] = useState<How>(
    Object.keys(v.openings).length > 0
      ? 'date'
      : v.sequential
        ? 'order'
        : Object.values(v.gates).some((g) => g.with !== '')
          ? 'each'
          : 'start',
  );
  const tabs = { practice: useFeature('practice'), mocks: useFeature('mocks') };
  const { MOCKS, ...lessons } = t.modes;
  const { start, pay, each, ...ways } = t.how;
  const sells = useFeature('sales');
  const ranks = useFeature('rewards');
  const level = v.level || levelOfStudents();
  const only = v.mode === 'MOCKS';
  return (
    <>
      <Options
        label={texts.names.study}
        // Un niño de kinder no rinde simulacros
        options={level !== 'KINDER' || only ? { ...lessons, MOCKS } : lessons}
        value={v.mode}
        onPick={(mode: Values['mode']) =>
          // El servidor también la enciende: un curso de simulacros siempre los muestra
          set({ mode, ...(mode === 'MOCKS' ? { has_mocks: true } : {}) })
        }
      />
      {only && !tabs.mocks && (
        <p className="bg-warn-soft rounded-xl px-4 py-3">{say(t.mocksOff)}</p>
      )}
      {!only && (
        <Pair>
          <Modules course={course} set={set} error={fields.modules} />
          <NumberField
            label={t.hours}
            min={1}
            max={2000}
            value={v.hours}
            onChange={(hours) => set({ hours })}
            error={fields.hours}
          />
        </Pair>
      )}
      <More
        used={how !== 'start' || byPay === true}
        wrong={Object.keys(fields).some((key) => /^(sequential|openings|gates)/.test(key))}
      >
        <Teachers course={course} onSaved={onSaved} />
        {(tabs.practice || (tabs.mocks && !only)) && (
          <fieldset className="grid gap-1">
            <legend className="mb-1 font-semibold">{t.extras}</legend>
            {tabs.practice && (
              <Check
                checked={v.has_practice}
                onChange={(e) => set({ has_practice: e.target.checked })}
              >
                {say(t.practice)}
              </Check>
            )}
            {tabs.mocks && !only && (
              <Check checked={v.has_mocks} onChange={(e) => set({ has_mocks: e.target.checked })}>
                {say(t.mocks)}
              </Check>
            )}
            {tabs.practice &&
              ranks &&
              v.has_practice &&
              level !== 'KINDER' &&
              level !== 'PRIMARY' && (
                <Check
                  checked={v.has_ranking}
                  onChange={(e) => set({ has_ranking: e.target.checked })}
                >
                  {t.ranking}
                </Check>
              )}
            <p className="text-muted">{say(t.extrasHint)}</p>
          </fieldset>
        )}
        {!only && (
          <>
            <Select
              label={t.opens}
              options={{
                ...(byPay ? {} : { start, each }),
                ...ways,
                ...(byPay === null ? {} : { pay }),
              }}
              value={byPay && how === 'start' ? 'pay' : how}
              onChange={(e) => {
                const next = e.target.value as How;
                setHow(next === 'pay' ? 'start' : next);
                set({
                  sequential: next === 'order',
                  openings: {},
                  // Al elegirlo, lo usual: uno detrás de otro
                  gates: Object.fromEntries(
                    course.sections.map((s, i) => [
                      s.id,
                      {
                        with: next === 'each' && i > 0 ? 'PREVIOUS' : '',
                        percent: v.gates[s.id]?.percent ?? String(PASS),
                      },
                    ]),
                  ),
                });
                if (next === 'pay' && !byPay) onByPay();
              }}
              error={fields.sequential}
            />
            {byPay && <p className="text-muted -mt-2">{t.payHint}</p>}
            {how === 'each' && !byPay && (
              <Gates course={course} v={v} set={set} fields={fields} sells={sells} />
            )}
            {how === 'date' && (
              <div className="grid gap-4">
                <p className="text-muted -mt-2">{t.opensHint}</p>
                <Pair>
                  {course.sections.map((s) => (
                    <Field
                      key={s.id}
                      label={say(t.opensAt(s.title))}
                      type="datetime-local"
                      value={toLocal(v.openings[s.id] ?? null)}
                      onChange={(e) =>
                        set({ openings: { ...v.openings, [s.id]: fromLocal(e.target.value) } })
                      }
                      error={fields[`openings.${s.id}`]}
                    />
                  ))}
                </Pair>
              </div>
            )}
          </>
        )}
      </More>
    </>
  );
}

/** Cómo se abre cada módulo y con cuánto se aprueba. El primero no tiene a quién esperar. */
function Gates({
  course,
  v,
  set,
  fields,
  sells,
}: Pick<StepProps, 'course' | 'v' | 'set' | 'fields'> & { sells: boolean }) {
  const { EARNED, ...free } = t.gates;
  return (
    <div className="grid gap-4">
      <p className="text-muted -mt-2">{t.passHint}</p>
      <ol className="sheet divide-line divide-y">
        {course.sections.map((s, i) => {
          const gate = v.gates[s.id] ?? { with: '', percent: String(PASS) };
          const change = (next: Partial<Gate>) =>
            set({ gates: { ...v.gates, [s.id]: { ...gate, ...next } } });
          const next = course.sections[i + 1];
          return (
            <li key={s.id} className="grid gap-4 py-4 sm:grid-cols-2">
              {i === 0 ? (
                <p className="self-center">
                  <span className="font-semibold">{t.gate(s.title)}</span> {t.first}
                </p>
              ) : (
                <Select
                  label={t.gate(s.title)}
                  options={sells || gate.with === 'EARNED' ? { ...free, EARNED } : free}
                  value={gate.with}
                  onChange={(e) => change({ with: e.target.value as Gate['with'] })}
                  error={fields[`gates.${s.id}.with`]}
                />
              )}
              {next && (v.gates[next.id]?.with ?? '') !== '' && (
                <NumberField
                  label={t.pass(s.title)}
                  min={0}
                  max={100}
                  value={gate.percent}
                  onChange={(percent) => change({ percent })}
                  error={fields[`gates.${s.id}.percent`]}
                />
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Se aplica al salir del campo: escribir «12» no quita módulos al pasar por «1». */
function Modules({
  course,
  set,
  error,
}: Pick<StepProps, 'course' | 'set'> & { error: string | undefined }) {
  const now = String(course.sections.length);
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <NumberField
      label={t.modules}
      hint={t.modulesHint}
      min={1}
      max={40}
      value={typed ?? now}
      onChange={setTyped}
      onBlur={() => {
        if (typed !== null && typed !== now && typed !== '') set({ modules: typed });
        setTyped(null);
      }}
      error={error}
    />
  );
}

/** Los elige la administración; quien enseña solo los ve. */
function Teachers({ course, onSaved }: { course: Draft; onSaved: (next: Draft) => void }) {
  const say = useSay();
  const teachers = course.teachers ?? [];
  const [wanted, setWanted] = useState<Person[]>(teachers);
  const name = (p: Person) => `${p.first_name} ${p.last_name}`.trim();
  const [problem, setProblem] = useState<string | null>(null);
  const change = (next: Person[]) => {
    const before = wanted;
    setWanted(next);
    setProblem(null);
    courses
      .teachers(
        course.id,
        next.map((p) => p.id),
      )
      .then(
        () => onSaved({ ...course, teachers: next }),
        (e: unknown) => {
          const { code, message } = asApiError(e);
          setWanted(before);
          setProblem(code === null ? common.settings.teachersFailed : message);
        },
      );
  };
  return (
    <div role="group" aria-label={say(t.teachers)} className="grid gap-3">
      <p className="font-semibold">{say(t.teachers)}</p>
      {problem && <Notice>{problem}</Notice>}
      {wanted.length === 0 ? (
        <p className="text-muted">{say(common.settings.noTeachers)}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {wanted.map((p) => (
            <li
              key={p.id}
              className={`bg-soft flex items-center gap-1 rounded-full py-1 pl-4 font-semibold ${course.can_choose_teachers ? 'pr-1' : 'pr-4'}`}
            >
              {name(p)}
              {course.can_choose_teachers && (
                <button
                  type="button"
                  aria-label={`${common.remove}: ${name(p)}`}
                  onClick={() => change(wanted.filter((x) => x.id !== p.id))}
                  className="hover:bg-surface grid size-9 place-items-center rounded-full"
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {course.can_choose_teachers && (
        <PersonPicker
          role="TEACHER"
          label={say(common.settings.searchTeacher)}
          exclude={wanted.map((p) => p.id)}
          action={common.people.addOne}
          onPick={(p) => change([...wanted, p])}
        />
      )}
    </div>
  );
}
