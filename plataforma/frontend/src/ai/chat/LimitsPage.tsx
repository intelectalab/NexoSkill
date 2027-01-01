import { type ReactNode, useState } from 'react';

import { when } from '../../dates';
import { useMay } from '../../permissions';
import { useSay } from '../../template';
import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Link } from '../../ui/Link';
import { Loaded } from '../../ui/Loaded';
import { More } from '../../ui/More';
import { Notice } from '../../ui/Notice';
import { PageNote, PageTitle } from '../../ui/PageTitle';
import { Select } from '../../ui/Select';
import { TextArea } from '../../ui/TextArea';
import { useLoad } from '../../ui/useLoad';
import { useSubmit } from '../../ui/useSubmit';
import { type Limits, limits } from './api';
import { limitTexts as t } from './texts';
import { Cut } from '../../ui/Cut';

const lines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

/** Lo que cada institución decide para la IA de sus alumnos. A quien no la administra le quedan los avisos que recibió. */
export function LimitsPage({ admin }: { admin: boolean }) {
  const say = useSay();
  const manages = useMay('institution.manage') && admin;
  return (
    <section className="grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-6">
      <header className="grid gap-1">
        <Link
          to="/creditos-ia"
          className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold"
        >
          {t.back}
        </Link>
        <PageTitle>{manages ? t.title : t.alerts.title}</PageTitle>
        <PageNote>{manages ? say(t.about) : t.alerts.about}</PageNote>
      </header>
      {manages ? (
        <>
          <Box title={t.alerts.title}>
            <Alerts />
          </Box>
          <Settings />
        </>
      ) : (
        <Alerts />
      )}
    </section>
  );
}

const Box = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="border-line bg-surface grid grid-cols-[minmax(0,1fr)] gap-4 rounded-2xl border p-5">
    <h2 className="text-xl font-bold">{title}</h2>
    {children}
  </section>
);

function Alerts() {
  const [found, error] = useLoad(limits.alerts, 'avisos');
  return (
    <Loaded value={found} error={error}>
      {(all) =>
        all.length === 0 ? (
          <p className="text-muted">{t.alerts.none}</p>
        ) : (
          <>
            <Cut shown={all.length} total={all.total} last />
            <ul className="divide-line max-h-96 divide-y overflow-y-auto">
              {all.map((a) => (
                <li key={a.id} className="grid py-3 break-words">
                  <strong>{a.student}</strong>
                  <span>
                    {[when(a.at), a.course && t.alerts.course(a.course)].filter(Boolean).join(', ')}
                  </span>
                  <span className="text-muted">{t.alerts.told(a.told)}</span>
                </li>
              ))}
            </ul>
          </>
        )
      }
    </Loaded>
  );
}

function Settings() {
  const [now, error, setNow] = useLoad(limits.show, 'limites');
  const [turn, setTurn] = useState(0);
  return (
    <Loaded value={now} error={error}>
      {(value) => (
        <Form
          key={turn}
          now={value}
          saved={turn > 0}
          onSaved={(next) => {
            setNow(next);
            setTurn((n) => n + 1);
          }}
        />
      )}
    </Loaded>
  );
}

/** Dónde vale una lista: «c:» un curso, «k:» una categoría. */
interface Some {
  key: string;
  where: string;
  words: string;
}

function Form({
  now,
  saved,
  onSaved,
}: {
  now: Limits;
  saved: boolean;
  onSaved: (next: Limits) => void;
}) {
  const say = useSay();
  const [touched, setTouched] = useState(false);
  const [all, setAll] = useState(() =>
    now.lists
      .filter((l) => !l.course_id && !l.category_id)
      .flatMap((l) => l.words)
      .join('\n'),
  );
  const [some, setSome] = useState<Some[]>(() =>
    now.lists
      .filter((l) => l.course_id ?? l.category_id)
      .map((l) => ({
        key: crypto.randomUUID(),
        where: l.course_id ? `c:${l.course_id}` : `k:${l.category_id ?? ''}`,
        words: l.words.join('\n'),
      })),
  );
  const [rules, setRules] = useState(now.student_rules);
  const [support, setSupport] = useState(now.support);
  const [risk, setRisk] = useState(now.risk.join('\n'));
  const [to, setTo] = useState(now.alert_to);
  const form = useSubmit(async () =>
    onSaved(
      await limits.save({
        student_rules: rules,
        support,
        risk: lines(risk),
        alert_to: to,
        lists: [
          { course_id: null, category_id: null, words: lines(all) },
          ...some
            .filter((s) => s.where !== '')
            .map((s) => ({
              course_id: s.where.startsWith('c:') ? s.where.slice(2) : null,
              category_id: s.where.startsWith('k:') ? s.where.slice(2) : null,
              words: lines(s.words),
            })),
        ],
      }),
    ),
  );
  const change = (key: string, part: Partial<Some>) =>
    setSome((list) => list.map((s) => (s.key === key ? { ...s, ...part } : s)));
  const wrong = (name: string) =>
    Object.entries(form.fields).find(([k]) => k === name || k.startsWith(`${name}.`))?.[1];
  return (
    <form
      onSubmit={form.onSubmit}
      onChange={() => setTouched(true)}
      noValidate
      className="grid grid-cols-[minmax(0,1fr)] gap-6"
    >
      <p className="bg-soft rounded-xl p-4">{t.honest}</p>
      <Box title={t.words.title}>
        <TextArea
          label={say(t.words.all)}
          hint={t.words.hint}
          rows={5}
          value={all}
          error={wrong('lists')}
          onChange={(e) => setAll(e.target.value)}
        />
        {some.map((s) => (
          <div key={s.key} className="border-line grid gap-3 border-t pt-4">
            <Select
              label={t.words.where}
              value={s.where}
              options={{
                '': t.words.pick,
                ...(now.categories.length > 0 && {
                  [t.words.categories]: Object.fromEntries(
                    now.categories.map((c) => [`k:${c.id}`, c.name]),
                  ),
                }),
                [say(t.words.courses)]: Object.fromEntries(
                  now.courses.map((c) => [`c:${c.id}`, c.title]),
                ),
              }}
              onChange={(e) => change(s.key, { where: e.target.value })}
            />
            <TextArea
              label={t.words.there}
              rows={3}
              value={s.words}
              onChange={(e) => change(s.key, { words: e.target.value })}
            />
            <Button
              look="plain"
              className="justify-self-start"
              onClick={() => {
                setTouched(true);
                setSome((list) => list.filter((x) => x.key !== s.key));
              }}
            >
              {t.words.remove}
            </Button>
          </div>
        ))}
        <p className="text-muted">{t.words.some}</p>
        <Button
          look="plain"
          className="justify-self-start"
          onClick={() =>
            setSome((list) => [...list, { key: crypto.randomUUID(), where: '', words: '' }])
          }
        >
          {say(t.words.add)}
        </Button>
      </Box>
      <Box title={t.risk.title}>
        <p>{t.risk.about}</p>
        <TextArea
          label={t.risk.support}
          hint={t.risk.supportHint}
          rows={5}
          maxLength={1000}
          value={support}
          error={wrong('support')}
          onChange={(e) => setSupport(e.target.value)}
        />
        <fieldset className="grid gap-1">
          <legend className="font-semibold">{t.risk.to}</legend>
          <p className="text-muted">{t.risk.toHint}</p>
          <div className="max-h-60 overflow-y-auto">
            {now.staff.map((p) => (
              <Check
                key={p.id}
                checked={to.includes(p.id)}
                onChange={(e) =>
                  setTo((ids) =>
                    e.target.checked ? [...ids, p.id] : ids.filter((id) => id !== p.id),
                  )
                }
              >
                {p.name}
              </Check>
            ))}
          </div>
        </fieldset>
        <More title={t.risk.phrases} wrong={wrong('risk') !== undefined}>
          <TextArea
            label={t.risk.phrases}
            hint={t.risk.phrasesHint}
            rows={10}
            value={risk}
            error={wrong('risk')}
            onChange={(e) => setRisk(e.target.value)}
          />
        </More>
      </Box>
      <Box title={say(t.rules.title)}>
        <TextArea
          label={say(t.rules.title)}
          hint={say(t.rules.hint)}
          placeholder={t.rules.placeholder}
          rows={4}
          maxLength={1000}
          value={rules}
          error={wrong('student_rules')}
          onChange={(e) => setRules(e.target.value)}
        />
      </Box>
      {form.message && <Notice>{form.message}</Notice>}
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={form.busy}>
          {t.save}
        </Button>
        {saved && !touched && <span role="status">{t.saved}</span>}
      </div>
    </form>
  );
}
