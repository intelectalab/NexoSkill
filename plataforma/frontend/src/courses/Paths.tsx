import { within } from './areas';
import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { ArrowDown, ArrowLeft, ArrowUp, X } from 'lucide-react';
import { MenuTitle, PageNote } from '../ui/PageTitle';
import { useState } from 'react';

import { Tag } from '../participation/common';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { courses } from './api';
import { type Path, type PathInput, paths } from './pathsApi';
import { texts } from './pathTexts';

const t = texts.staff;

/** Las rutas que arma la institución. */
export function Paths() {
  const say = useSay();
  const [first, error] = useLoad(paths.all, 'paths');
  const [saved, setSaved] = useState<Path[] | null>(null);
  const [editing, setEditing] = useState<Path | 'new' | null>(null);
  const [removing, setRemoving] = useState<Path | null>(null);
  const add = <Button onClick={() => setEditing('new')}>{t.create}</Button>;
  return (
    <section className="grid gap-6">
      <Link
        to="/cursos"
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {say(t.back)}
      </Link>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid min-w-0 flex-1 basis-72 gap-2">
          <MenuTitle>{texts.title}</MenuTitle>
          <PageNote>{say(t.about)}</PageNote>
        </div>
        {add}
      </header>
      <Loaded value={saved ?? first} error={error}>
        {(list) =>
          list.length === 0 ? (
            <Empty action={add}>{say(t.empty)}</Empty>
          ) : (
            <ul className="sheet divide-line divide-y">
              {list.map((path) => (
                <li key={path.id} className="flex flex-wrap items-start justify-between gap-4 py-5">
                  <div className="grid min-w-0 flex-1 basis-64 gap-2">
                    <h2 className="text-2xl leading-tight font-bold break-words">{path.name}</h2>
                    {path.audience && <p className="text-muted break-words">{path.audience}</p>}
                    <ol className="grid list-decimal gap-1 pl-6">
                      {path.courses.map((c) => (
                        <li key={c.id} className="break-words">
                          {c.title}
                          {!c.published && (
                            <span className="text-warn block font-semibold">{say(t.draft)}</span>
                          )}
                        </li>
                      ))}
                    </ol>
                    <p className="text-muted">{say(t.followers(path.followers))}</p>
                    {!path.visible && (
                      <span className="justify-self-start">
                        <Tag warn>{t.hidden}</Tag>
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      look="plain"
                      aria-label={texts.of(texts.edit, path.name)}
                      onClick={() => setEditing(path)}
                    >
                      {texts.edit}
                    </Button>
                    <Button
                      look="plain"
                      aria-label={texts.of(t.remove, path.name)}
                      onClick={() => setRemoving(path)}
                    >
                      {t.remove}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {editing && (
        <Edit
          path={editing === 'new' ? null : editing}
          onDone={(next) => {
            setSaved(next);
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <Confirm
          title={t.removeTitle(removing.name)}
          detail={say(t.removeDetail(removing.followers))}
          action={t.remove}
          onConfirm={async () => setSaved(await paths.remove(removing.id))}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  );
}

const small =
  'hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-30';

function Edit({
  path,
  onDone,
  onClose,
}: {
  path: Path | null;
  onDone: (next: Path[]) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [found, error] = useLoad((signal) => courses.every('', signal), 'courses');
  const all = found?.data.filter((c) => !c.archived);
  const areas = found?.areas ?? [];
  const [draft, setDraft] = useState<PathInput>({
    name: path?.name ?? '',
    audience: path?.audience ?? '',
    visible: path?.visible ?? true,
    courses: path?.courses.map((c) => c.id) ?? [],
  });
  const change = (next: Partial<PathInput>) => setDraft((now) => ({ ...now, ...next }));
  const form = useSubmit(async () => onDone(await paths.save(path?.id ?? null, draft)));
  const problem = form.message ?? error;
  // Mientras llega la lista, los que ya están en la ruta se conocen de antes
  const known = new Map(path?.courses.map((c) => [c.id, c] as const));
  for (const c of all ?? []) known.set(c.id, c);
  const rest = (all ?? []).filter((c) => !draft.courses.includes(c.id));
  // Una categoría pone de una vez los cursos que tiene hoy: después se ordenan a mano
  const used = [...new Set(rest.map((c) => c.category).filter((c) => c != null))];
  const mothers = areas.filter((a) => used.some((x) => within(areas, a.name).includes(x)));
  const categories = (areas.length > 0 ? mothers.map((a) => a.name) : used).map(
    (name): [string, string[]] => [
      name,
      rest
        .filter((c) => c.category != null && within(areas, name).includes(c.category))
        .map((c) => c.id),
    ],
  );
  const move = (from: number, by: number) => {
    const next = [...draft.courses];
    next.splice(from + by, 0, ...next.splice(from, 1));
    change({ courses: next });
  };
  return (
    <Dialog title={path ? t.editTitle : t.create} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        {problem && <Notice>{problem}</Notice>}
        <Field
          label={t.name}
          value={draft.name}
          maxLength={60}
          error={form.fields.name}
          onChange={(e) => change({ name: e.target.value })}
        />
        <Field
          label={t.audience}
          hint={t.audienceHint}
          value={draft.audience}
          maxLength={160}
          error={form.fields.audience}
          onChange={(e) => change({ audience: e.target.value })}
        />
        <fieldset className="grid gap-2">
          <legend className="font-semibold">{say(t.order)}</legend>
          {draft.courses.length === 0 ? (
            <p className="text-muted">{say(all?.length === 0 ? t.noCourses : t.noneYet)}</p>
          ) : (
            <ol className="sheet divide-line divide-y">
              {draft.courses.map((id, i) => {
                const course = known.get(id);
                const title = course?.title ?? '';
                return (
                  <li key={id} className="flex items-center gap-1 py-1">
                    <span className="w-7 shrink-0 font-bold tabular-nums">{i + 1}</span>
                    <span className="min-w-0 flex-1 break-words">
                      {title}
                      {course && !course.published && (
                        <span className="text-warn block font-semibold">{say(t.draft)}</span>
                      )}
                    </span>
                    <button
                      type="button"
                      className={small}
                      aria-label={t.up(title)}
                      disabled={i === 0}
                      onClick={() => move(i, -1)}
                    >
                      <ArrowUp aria-hidden="true" className="size-5" />
                    </button>
                    <button
                      type="button"
                      className={small}
                      aria-label={t.down(title)}
                      disabled={i === draft.courses.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      <ArrowDown aria-hidden="true" className="size-5" />
                    </button>
                    <button
                      type="button"
                      className={small}
                      aria-label={t.out(title)}
                      onClick={() => change({ courses: draft.courses.filter((c) => c !== id) })}
                    >
                      <X aria-hidden="true" className="size-5" />
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
          {form.fields.courses && (
            <p role="alert" className="text-bad font-semibold">
              {form.fields.courses}
            </p>
          )}
          {rest.length > 0 && (
            <Select
              label={say(t.add)}
              options={{
                '': say(t.pick),
                ...Object.fromEntries(
                  categories.map(([name, ids]) => [
                    `cat:${name}`,
                    say(t.wholeCategory(name, ids.length)),
                  ]),
                ),
                ...Object.fromEntries(rest.map((c) => [c.id, c.title])),
              }}
              value=""
              onChange={(e) =>
                e.target.value &&
                change({
                  courses: [
                    ...draft.courses,
                    ...(categories.find(([name]) => `cat:${name}` === e.target.value)?.[1] ?? [
                      e.target.value,
                    ]),
                  ],
                })
              }
            />
          )}
          {categories.length > 0 && <p className="text-muted">{say(t.noFuture)}</p>}
        </fieldset>
        <Check checked={draft.visible} onChange={(e) => change({ visible: e.target.checked })}>
          {say(t.visible)}
        </Check>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {texts.save}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
