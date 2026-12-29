import { Empty } from '../ui/Empty';
import { X } from 'lucide-react';
import { useEffect, useState } from 'react';

import { day } from '../dates';
import { asApiError } from '../http';
import { Tag } from '../participation/common';
import { useMay } from '../permissions';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useSubmit } from '../ui/useSubmit';
import { type AddResult, courses, type Group, groups as groupsApi, type Person } from './api';
import { PersonPicker } from './PersonPicker';
import { texts } from './texts';

const t = texts.people;

type Data = Awaited<ReturnType<typeof courses.participants>>;

export function Participants({ courseId }: { courseId: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [allGroups, setAllGroups] = useState<Group[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AddResult | null>(null);
  const [list, setList] = useState('');
  const [group, setGroup] = useState('');
  const [removing, setRemoving] = useState<Person | null>(null);
  const [version, setVersion] = useState(0);
  const edits = useMay('courses.enroll');

  useEffect(() => {
    const controller = new AbortController();
    courses.participants(courseId, controller.signal).then(setData, (e: unknown) => {
      if (!controller.signal.aborted) setError(asApiError(e).message);
    });
    groupsApi.list(controller.signal).then(setAllGroups, () => undefined);
    return () => controller.abort();
  }, [courseId, version]);

  const refresh = () => setVersion((n) => n + 1);
  const add = useSubmit(async () => {
    setResult(await courses.enroll(courseId, { list }));
    setList('');
    refresh();
  });
  const link = useSubmit(async () => {
    const { added } = await courses.linkGroup(courseId, group);
    setResult({ added, unknown: [] });
    setGroup('');
    refresh();
  });

  if (data === null) return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;
  const enrolled = data.students.map((s) => s.id);
  const free = allGroups.filter((g) => !data.groups.some((d) => d.id === g.id));

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
      <section className="grid content-start gap-3">
        <h2 className="text-2xl font-bold">{t.title}</h2>
        <p role="status" className={result ? 'text-ok font-semibold' : 'sr-only'}>
          {result && t.added(result.added)}
        </p>
        {result && result.unknown.length > 0 && (
          <div className="bg-warn-soft text-warn rounded-xl p-4">
            <p className="font-semibold">{t.unknown}</p>
            <p className="break-all">{result.unknown.join(', ')}</p>
          </div>
        )}
        {data.students.length === 0 ? (
          <Empty>{t.empty}</Empty>
        ) : (
          <ul className="sheet divide-line divide-y">
            {data.students.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 px-2 py-3"
              >
                <span className="min-w-0 flex-1 basis-48">
                  <span className="block font-semibold break-words">
                    {s.last_name}, {s.first_name}
                  </span>
                  <span className="text-muted block break-all">{s.code ?? s.email}</span>
                  {s.up_to_date != null && (
                    <Tag ok warn={!s.up_to_date}>
                      {s.up_to_date ? t.upToDate : t.behind}
                    </Tag>
                  )}
                </span>
                <span className="flex items-center gap-3">
                  <span className="grid gap-1 text-right">
                    <span className="text-muted text-[0.9375rem] tabular-nums">
                      {t.progress(s.progress)}
                    </span>
                    <span
                      className="bg-soft block h-2 w-28 overflow-hidden rounded-full"
                      aria-hidden="true"
                    >
                      <span
                        className="bg-ok block h-full"
                        style={{ width: `${String(s.progress)}%` }}
                      />
                    </span>
                  </span>
                  {edits && (
                    <button
                      type="button"
                      onClick={() => setRemoving(s)}
                      aria-label={t.remove(`${s.first_name} ${s.last_name}`)}
                      className="hover:bg-soft grid size-11 place-items-center rounded-full"
                    >
                      <X aria-hidden="true" className="size-5" />
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {(data.waiting ?? []).length > 0 && (
          <section className="mt-6 grid gap-3">
            <h3 className="text-xl font-bold">{t.waiting}</h3>
            <p className="text-muted">{t.waitingHint}</p>
            <ol className="sheet divide-line divide-y">
              {data.waiting?.map((w) => (
                <li key={w.id} className="flex items-center justify-between gap-3 px-2 py-3">
                  <span className="grid min-w-0">
                    <span className="font-semibold break-words">
                      {w.last_name}, {w.first_name}
                    </span>
                    <span className="text-muted">
                      {w.told_at ? t.told(day(w.told_at)) : t.since(day(w.at))}
                    </span>
                  </span>
                  {edits && (
                    <button
                      type="button"
                      aria-label={t.unwait(`${w.first_name} ${w.last_name}`)}
                      className="hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full"
                      onClick={() =>
                        void courses
                          .unwait(courseId, w.id)
                          .then(refresh, (e: unknown) => setError(asApiError(e).message))
                      }
                    >
                      <X aria-hidden="true" className="size-5" />
                    </button>
                  )}
                </li>
              ))}
            </ol>
            {error && <Notice>{error}</Notice>}
          </section>
        )}
      </section>

      {edits && (
        <aside className="grid content-start gap-6">
          <section className="border-line grid gap-4 border-t pt-4">
            <h3 className="text-xl font-bold">{t.add}</h3>
            <PersonPicker
              role="STUDENT"
              label={t.search}
              exclude={enrolled}
              action={t.addOne}
              onPick={(p) => {
                void courses.enroll(courseId, { student_ids: [p.id] }).then((r) => {
                  setResult(r);
                  refresh();
                });
              }}
            />
            <form onSubmit={add.onSubmit} className="grid gap-2" noValidate>
              <label className="grid gap-1">
                <span className="font-semibold">{t.paste}</span>
                <textarea
                  value={list}
                  onChange={(e) => setList(e.target.value)}
                  rows={4}
                  className="border-muted bg-surface rounded-xl border px-4 py-3"
                />
              </label>
              {(add.fields.list ?? add.message) && (
                <p className="text-bad font-semibold">{add.fields.list ?? add.message}</p>
              )}
              <Button
                type="submit"
                look="plain"
                disabled={add.busy || list.trim() === ''}
                className="justify-self-start"
              >
                {t.addList}
              </Button>
            </form>
          </section>

          <section className="border-line grid gap-3 border-t pt-4">
            <h3 className="text-xl font-bold">{t.groups}</h3>
            <p className="text-muted">{t.groupsHint}</p>
            {data.groups.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {data.groups.map((g) => (
                  <li
                    key={g.id}
                    className="bg-soft flex items-center gap-1 rounded-full py-1 pr-1 pl-4 font-semibold"
                  >
                    {g.name}
                    <button
                      type="button"
                      aria-label={`${texts.remove}: ${g.name}`}
                      className="hover:bg-surface grid size-9 place-items-center rounded-full"
                      onClick={() => void courses.unlinkGroup(courseId, g.id).then(refresh)}
                    >
                      <X aria-hidden="true" className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {data.groups.length > 0 && (
              <p className="text-muted text-[0.9375rem]">{t.removeGroupNote}</p>
            )}
            {allGroups.length === 0 ? (
              <p className="text-muted">{t.noGroups}</p>
            ) : (
              free.length > 0 && (
                <form onSubmit={link.onSubmit} className="grid gap-2" noValidate>
                  <Select
                    label={t.addGroup}
                    options={{
                      '': t.chooseGroup,
                      ...Object.fromEntries(free.map((g) => [g.id, g.name])),
                    }}
                    value={group}
                    onChange={(e) => setGroup(e.target.value)}
                    error={link.fields.group_id}
                  />
                  <Button
                    type="submit"
                    look="plain"
                    disabled={link.busy || group === ''}
                    className="justify-self-start"
                  >
                    {t.addGroup}
                  </Button>
                </form>
              )
            )}
          </section>
        </aside>
      )}

      {removing && (
        <Confirm
          title={t.remove(`${removing.first_name} ${removing.last_name}`)}
          detail={t.removeDetail}
          action={texts.confirm}
          onConfirm={async () => {
            await courses.unenroll(courseId, removing.id);
            setResult(null);
            refresh();
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
}
