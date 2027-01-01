import { ArrowDown, ArrowUp, GripVertical, Merge, Pencil, X } from 'lucide-react';
import { useState } from 'react';

import { asApiError } from '../http';
import { drawing } from '../questions/board/catalog';
import { DrawingPicker } from '../questions/board/DrawingPicker';
import { moved } from '../questions/kinds/rows';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Cancel } from '../ui/Cancel';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Empty } from '../ui/Empty';
import { Field } from '../ui/Field';
import { IconButton } from '../ui/IconButton';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Alike, AlikeCategory, alikeOf } from './AlikeCategory';
import { type Category, categories } from './api';
import { MergeCategory } from './MergeCategory';
import { texts } from './texts';

const t = texts.categories;

/** Las que están al mismo nivel que esa, y dentro de la misma. */
const beside = (all: Category[], c: Category) =>
  all.filter((x) => (x.parent ?? null) === (c.parent ?? null));

/** Las principales donde puede ir otra. */
const mothersOf = (all: Category[], self?: string) => ({
  '': t.noParent,
  ...Object.fromEntries(
    all.filter((c) => c.parent == null && c.id !== self).map((c) => [c.id, c.name]),
  ),
});

/** Con qué se agrupan los cursos. Todo se hace en la misma lista; el dibujo, al cambiarla. */
export function Categories({ onClose }: { onClose: () => void }) {
  const say = useSay();
  const [list, error, setList] = useLoad(categories.list, 'categorias');
  const [editing, setEditing] = useState<Category | null>(null);
  const [removing, setRemoving] = useState<Category | null>(null);
  const [merging, setMerging] = useState<{ category: Category; why: boolean } | null>(null);
  const [dragged, setDragged] = useState<Category | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const all = list ?? [];

  /** Cambia de lugar entre las de su nivel. La que tiene otras dentro se mueve con ellas. */
  const move = (c: Category, to: number) => {
    const row = beside(all, c);
    const from = row.indexOf(c);
    if (to === from) return;
    const next = moved(row, from, to);
    const mains = c.parent == null ? next : all.filter((x) => x.parent == null);
    const ordered = mains.flatMap((main) => [
      main,
      ...(main.id === c.parent ? next : all.filter((x) => x.parent === main.id)),
    ]);
    setList(ordered);
    setProblem(null);
    void categories.order(ordered.map((x) => x.id)).then(setList, (e: unknown) => {
      setList(all);
      setProblem(asApiError(e).message);
    });
  };

  if (editing !== null)
    return (
      <Edit
        category={editing}
        all={all}
        onSaved={(next) => {
          setList(next);
          setEditing(null);
        }}
        onClose={() => setEditing(null)}
      />
    );
  if (merging)
    return (
      <MergeCategory
        category={merging.category}
        all={all}
        why={merging.why}
        onDone={(next) => {
          setList(next);
          setMerging(null);
        }}
        onClose={() => setMerging(null)}
      />
    );
  if (removing)
    return (
      <Confirm
        title={t.removeTitle(removing.name)}
        detail={say(t.removeDetail)}
        action={t.removeAction}
        onConfirm={async () => setList(await categories.remove(removing.id))}
        onClose={() => setRemoving(null)}
      />
    );
  return (
    <Dialog title={t.title} wide onClose={onClose}>
      <div className="grid gap-5">
        <p className="text-muted">{say(t.detail)}</p>
        {problem && <Notice>{problem}</Notice>}
        <Loaded value={list} error={error}>
          {() =>
            all.length === 0 ? (
              <Empty>{t.none}</Empty>
            ) : (
              <ul className="border-line divide-line divide-y rounded-2xl border">
                {all.map((c) => {
                  const row = beside(all, c);
                  const i = row.indexOf(c);
                  const takes = dragged !== null && row.includes(dragged) && dragged !== c;
                  const empty = c.courses === 0 && !all.some((x) => x.parent === c.id);
                  return (
                    <li
                      key={c.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', c.name);
                        setDragged(c);
                      }}
                      onDragEnd={() => setDragged(null)}
                      onDragOver={(e) => {
                        if (takes) e.preventDefault();
                      }}
                      onDrop={(e) => {
                        if (!takes) return;
                        e.preventDefault();
                        move(dragged, i);
                        setDragged(null);
                      }}
                      className={`hover:bg-soft flex flex-wrap items-center justify-end gap-x-3 px-4 py-2 ${c.parent ? 'pl-10' : ''} ${dragged === c ? 'opacity-50' : ''}`}
                    >
                      {/* En un teléfono se ordena con las flechas */}
                      <span
                        aria-hidden="true"
                        title={t.drag}
                        className="text-muted -ml-2 cursor-grab max-sm:hidden"
                      >
                        <GripVertical className="size-5" />
                      </span>
                      {c.drawing && (
                        <img
                          src={drawing(c.drawing).url}
                          alt=""
                          draggable={false}
                          className="size-10 shrink-0"
                        />
                      )}
                      <span className="min-w-40 flex-1">
                        <span className="block font-semibold break-words">{c.name}</span>
                        <span className="text-muted text-[0.9375rem]">
                          {say(t.courses(c.courses))}
                        </span>
                      </span>
                      <span className="flex">
                        <IconButton
                          label={`${t.up}: ${c.name}`}
                          icon={ArrowUp}
                          disabled={i === 0}
                          onClick={() => move(c, i - 1)}
                        />
                        <IconButton
                          label={`${t.down}: ${c.name}`}
                          icon={ArrowDown}
                          disabled={i === row.length - 1}
                          onClick={() => move(c, i + 1)}
                        />
                        <IconButton
                          label={`${t.edit}: ${c.name}`}
                          icon={Pencil}
                          onClick={() => setEditing(c)}
                        />
                        <IconButton
                          label={`${t.merge}: ${c.name}`}
                          icon={Merge}
                          disabled={all.length < 2}
                          onClick={() => setMerging({ category: c, why: false })}
                        />
                        <IconButton
                          label={`${t.remove}: ${c.name}`}
                          icon={X}
                          onClick={() =>
                            empty ? setRemoving(c) : setMerging({ category: c, why: true })
                          }
                        />
                      </span>
                    </li>
                  );
                })}
              </ul>
            )
          }
        </Loaded>
        {list && <Add all={all} onAdded={setList} />}
      </div>
    </Dialog>
  );
}

function Add({ all, onAdded }: { all: Category[]; onAdded: (list: Category[]) => void }) {
  const [name, setName] = useState('');
  const [parent, setParent] = useState('');
  const [alike, setAlike] = useState<Alike | null>(null);
  const send = async (sure: boolean) => {
    try {
      const { data } = await categories.save(null, {
        name,
        drawing: null,
        parent: parent || null,
        sure,
      });
      onAdded(data);
      setName('');
    } catch (e) {
      const found = alikeOf(e, name);
      setAlike(found);
      if (!found) throw e;
      return;
    }
    setAlike(null);
  };
  const add = useSubmit(() => send(false));
  const anyway = useSubmit(() => send(true));
  return (
    <form onSubmit={add.onSubmit} noValidate className="grid gap-3">
      {(add.message ?? anyway.message) && <Notice>{add.message ?? anyway.message}</Notice>}
      <Field
        label={t.fresh}
        value={name}
        maxLength={60}
        autoComplete="off"
        onChange={(e) => {
          setName(e.target.value);
          setAlike(null);
        }}
        error={add.fields.name ?? anyway.fields.name}
        suffix={
          <Button type="submit" disabled={add.busy || name.trim() === ''}>
            {t.add}
          </Button>
        }
      />
      {all.length > 0 && name.trim() !== '' && (
        <Select
          label={t.parent}
          options={mothersOf(all)}
          value={parent}
          onChange={(e) => setParent(e.target.value)}
          error={add.fields.parent}
        />
      )}
      {alike && (
        <AlikeCategory
          alike={alike}
          busy={anyway.busy}
          onUse={() => {
            // Ya está en la lista: no hay nada que crear
            setName('');
            setAlike(null);
          }}
          onCreate={anyway.run}
        />
      )}
    </form>
  );
}

function Edit({
  category,
  all,
  onSaved,
  onClose,
}: {
  category: Category;
  all: Category[];
  onSaved: (list: Category[]) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [name, setName] = useState(category.name);
  const [picked, setPicked] = useState(category.drawing);
  const was = category.parent ?? '';
  const [parent, setParent] = useState(was);
  const holds = all.some((c) => c.parent === category.id);
  const form = useSubmit(async () =>
    onSaved(
      (
        await categories.save(category.id, {
          name,
          drawing: picked,
          ...(parent === was ? {} : { parent: parent || null }),
        })
      ).data,
    ),
  );
  return (
    <Dialog title={t.editTitle} wide onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-5">
        <Field
          label={t.name}
          hint={category.courses > 0 ? say(t.nameHint(category.courses)) : undefined}
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          error={form.fields.name}
        />
        {all.length > 1 && (
          <div className="grid gap-2">
            <Select
              label={t.parent}
              options={mothersOf(all, category.id)}
              value={parent}
              disabled={holds}
              hint={holds ? t.hasInside : undefined}
              onChange={(e) => setParent(e.target.value)}
              error={form.fields.parent}
            />
            {parent !== was && category.courses > 0 && (
              <>
                {was && <Reach of={all.find((c) => c.id === was)} say={t.leaves} />}
                {parent && <Reach of={all.find((c) => c.id === parent)} say={t.joins} />}
              </>
            )}
          </div>
        )}
        <div role="group" aria-label={t.drawing} className="grid gap-2">
          <p className="font-semibold">{t.drawing}</p>
          <p className="text-muted">{say(t.drawingHint)}</p>
          <DrawingPicker
            value={picked}
            onPick={(code) => setPicked(code === picked ? null : code)}
          />
          {form.fields.drawing && <p className="text-bad font-semibold">{form.fields.drawing}</p>}
        </div>
        {form.message && <Notice>{form.message}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.save}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}

/** Lo que ya se vende o se anuncia por la que la contiene cambia con ella: se dice antes de guardar. */
function Reach({
  of: mother,
  say: tell,
}: {
  of: Category | undefined;
  say: (mother: string, what: string) => string;
}) {
  const say = useSay();
  const [uses] = useLoad(
    (signal) => (mother ? categories.uses(mother.id, signal) : Promise.resolve({})),
    mother?.id ?? '',
  );
  // Las pruebas de nivel ya rendidas no cambian
  const what = t.uses({ ...uses, tests: 0 });
  return (
    mother &&
    what !== '' && (
      <p role="status" className="bg-warn-soft rounded-xl p-4">
        {say(tell(mother.name, what))}
      </p>
    )
  );
}
