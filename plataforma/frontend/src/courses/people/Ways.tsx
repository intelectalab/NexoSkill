import { X } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';

import { asApiError } from '../../http';
import { useMay } from '../../permissions';
import { useFeature, useSay } from '../../template';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Link } from '../../ui/Link';
import { Notice } from '../../ui/Notice';
import { Select } from '../../ui/Select';
import { Status } from '../../ui/Status';
import { Switch } from '../../ui/Switch';
import { useLoad } from '../../ui/useLoad';
import { useSubmit } from '../../ui/useSubmit';
import { courses, type Draft, groups as allGroups, type InParts, type Paying } from '../api';
import { texts } from '../texts';
import { useByHand } from './ByHand';
import { peopleTexts } from './texts';

const t = peopleTexts.ways;

/** Cómo se entra al curso, cada forma con su interruptor. Son los mismos datos de «Quién entra», en Ajustes. */
export function Ways({
  course,
  groups,
  inParts,
  onChange,
  onLinked,
  onUnlinked,
}: {
  course: Draft;
  groups: { id: string; name: string }[];
  inParts?: InParts | undefined;
  onChange: (next: Draft) => void;
  onLinked: (added: number) => void;
  onUnlinked: () => void;
}) {
  const say = useSay();
  const allowed = (way: 'SELF' | 'KEY') => course.ways?.includes(way) !== false;
  const edits = useMay('courses.edit');
  const sells = [useFeature('sales'), useMay('sales.manage')].every(Boolean);
  const [known] = useLoad((signal) => allGroups.list(signal), 'groups');
  const [group, setGroup] = useState('');
  const [withKey, setWithKey] = useState(Boolean(course.enroll_key));
  const [key, setKey] = useState(course.enroll_key ?? '');
  const [failed, setFailed] = useState<string | null>(null);
  const send = (next: Parameters<typeof courses.settings>[1]) => {
    setFailed(null);
    courses
      .settings(course.id, next)
      .then(onChange, (e: unknown) => setFailed(asApiError(e).message));
  };
  const saveKey = useSubmit(async () =>
    onChange(await courses.settings(course.id, { enroll_key: key.trim() || null })),
  );
  const paid = useRef<Paying>({});
  const link = useSubmit(async () => {
    const { added } = await courses.linkGroup(course.id, group, paid.current);
    setGroup('');
    onLinked(added);
  });
  const [ask, asking] = useByHand(inParts, course.id);
  const free = (known ?? []).filter((g) => !groups.some((d) => d.id === g.id));
  const way = ([name, detail]: string[], end: ReactNode, more?: ReactNode) => (
    <li className="grid gap-3 py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-semibold">{say(name ?? '')}</p>
          <p className="text-muted">{say(detail ?? '')}</p>
        </div>
        {end}
      </div>
      {more}
    </li>
  );
  const always = <Status tone="ok">{t.on}</Status>;
  return (
    <section className="grid gap-3">
      <h2 className="text-2xl font-bold">{t.title}</h2>
      <p className="text-muted">{t.detail}</p>
      {failed && <Notice>{failed}</Notice>}
      <ul className="sheet divide-line divide-y">
        {way(t.manual, always)}
        {(course.self_enroll || allowed('SELF')) &&
          way(
            t.self,
            edits ? (
              <Switch
                label={course.self_enroll ? t.on : t.off}
                name={say(t.self[0] ?? '')}
                on={course.self_enroll ?? false}
                onChange={(self_enroll) => send({ self_enroll })}
              />
            ) : (
              course.self_enroll && always
            ),
          )}
        {(withKey || allowed('KEY')) &&
          way(
            t.key,
            edits ? (
              <Switch
                label={withKey ? t.on : t.off}
                name={say(t.key[0] ?? '')}
                on={withKey}
                onChange={(on) => {
                  setWithKey(on);
                  if (!on) {
                    setKey('');
                    if (course.enroll_key) send({ enroll_key: null });
                  }
                }}
              />
            ) : (
              course.enroll_key && always
            ),
            withKey && edits && (
              <form onSubmit={saveKey.onSubmit} noValidate className="grid max-w-xl gap-2">
                {saveKey.message && <Notice>{saveKey.message}</Notice>}
                <Field
                  label={t.keyLabel}
                  hint={t.keyHint}
                  maxLength={40}
                  autoComplete="off"
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  error={saveKey.fields.enroll_key}
                  suffix={
                    <Button
                      type="submit"
                      look="plain"
                      disabled={
                        saveKey.busy ||
                        key.trim() === '' ||
                        key.trim() === (course.enroll_key ?? '')
                      }
                    >
                      {t.keySave}
                    </Button>
                  }
                />
              </form>
            ),
          )}
        {way(
          t.group,
          groups.length > 0 && always,
          <div className="grid gap-3">
            {groups.length > 0 && (
              <>
                <ul className="flex flex-wrap gap-2">
                  {groups.map((g) => (
                    <li
                      key={g.id}
                      className="bg-soft flex items-center gap-1 rounded-full py-1 pr-1 pl-4 font-semibold"
                    >
                      {g.name}
                      <button
                        type="button"
                        aria-label={`${texts.remove}: ${g.name}`}
                        className="hover:bg-surface grid size-9 place-items-center rounded-full"
                        onClick={() => void courses.unlinkGroup(course.id, g.id).then(onUnlinked)}
                      >
                        <X aria-hidden="true" className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="text-muted text-[0.9375rem]">{texts.people.removeGroupNote}</p>
              </>
            )}
            {known?.length === 0 ? (
              <p className="text-muted">{texts.people.noGroups}</p>
            ) : (
              free.length > 0 && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    ask((paying) => {
                      paid.current = paying;
                      link.run();
                    });
                  }}
                  noValidate
                  className="flex max-w-xl flex-wrap items-end gap-3"
                >
                  <div className="min-w-52 flex-1">
                    <Select
                      label={texts.people.addGroup}
                      options={{
                        '': texts.people.chooseGroup,
                        ...Object.fromEntries(free.map((g) => [g.id, g.name])),
                      }}
                      value={group}
                      onChange={(e) => setGroup(e.target.value)}
                      error={
                        link.fields.group_id ??
                        link.fields.seats ??
                        link.fields.order ??
                        link.message ??
                        undefined
                      }
                    />
                  </div>
                  <Button type="submit" look="plain" disabled={link.busy || group === ''}>
                    {peopleTexts.addOne}
                  </Button>
                </form>
              )
            )}
          </div>,
        )}
        {sells &&
          way(
            t.sale,
            <Link
              to={`/cursos/${course.id}/ajustes`}
              className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
            >
              {t.saleGo}
            </Link>,
          )}
      </ul>
      {asking}
    </section>
  );
}
