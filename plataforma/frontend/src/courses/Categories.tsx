import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { ArrowDown, ArrowUp, Pencil, X } from 'lucide-react';
import { useState } from 'react';

import { asApiError } from '../http';
import { drawing } from '../questions/board/catalog';
import { DrawingPicker } from '../questions/board/DrawingPicker';
import { moved } from '../questions/kinds/rows';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { IconButton } from '../ui/IconButton';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Category, categories } from './api';
import { texts } from './texts';

const t = texts.categories;

/** Con qué se agrupan los cursos. Todo se hace en la misma lista; el dibujo, al cambiarla. */
export function Categories({ onClose }: { onClose: () => void }) {
  const say = useSay();
  const [list, error, setList] = useLoad(categories.list, 'categorias');
  const [editing, setEditing] = useState<Category | null>(null);
  const [removing, setRemoving] = useState<Category | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [name, setName] = useState('');
  const add = useSubmit(async () => {
    setList(await categories.save(null, { name, drawing: null }));
    setName('');
  });
  const move = (from: number, to: number) => {
    if (!list) return;
    const next = moved(list, from, to);
    setList(next);
    setProblem(null);
    void categories.order(next.map((c) => c.id)).then(setList, (e: unknown) => {
      setList(list);
      setProblem(asApiError(e).message);
    });
  };

  if (editing !== null)
    return (
      <Edit
        category={editing}
        onSaved={(next) => {
          setList(next);
          setEditing(null);
        }}
        onClose={() => setEditing(null)}
      />
    );
  if (removing)
    return (
      <Confirm
        title={t.removeTitle(removing.name)}
        detail={say(t.removeDetail(removing.courses))}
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
          {(all) =>
            all.length === 0 ? (
              <Empty>{t.none}</Empty>
            ) : (
              <ul className="border-line divide-line divide-y rounded-2xl border">
                {all.map((c, i) => (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center justify-end gap-x-3 px-4 py-2"
                  >
                    {c.drawing && (
                      <img src={drawing(c.drawing).url} alt="" className="size-10 shrink-0" />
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
                        onClick={() => move(i, i - 1)}
                      />
                      <IconButton
                        label={`${t.down}: ${c.name}`}
                        icon={ArrowDown}
                        disabled={i === all.length - 1}
                        onClick={() => move(i, i + 1)}
                      />
                      <IconButton
                        label={`${t.edit}: ${c.name}`}
                        icon={Pencil}
                        onClick={() => setEditing(c)}
                      />
                      <IconButton
                        label={`${t.remove}: ${c.name}`}
                        icon={X}
                        onClick={() => setRemoving(c)}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
        <form onSubmit={add.onSubmit} noValidate className="grid gap-3">
          {add.message && <Notice>{add.message}</Notice>}
          <Field
            label={t.fresh}
            value={name}
            maxLength={60}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
            error={add.fields.name}
            suffix={
              <Button type="submit" disabled={add.busy || name.trim() === ''}>
                {t.add}
              </Button>
            }
          />
        </form>
      </div>
    </Dialog>
  );
}

function Edit({
  category,
  onSaved,
  onClose,
}: {
  category: Category;
  onSaved: (list: Category[]) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [name, setName] = useState(category.name);
  const [picked, setPicked] = useState(category.drawing);
  const form = useSubmit(async () =>
    onSaved(await categories.save(category.id, { name, drawing: picked })),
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
