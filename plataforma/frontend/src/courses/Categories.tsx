import { Empty } from '../ui/Empty';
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
import { Loaded } from '../ui/Loaded';
import { Menu } from '../ui/Menu';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Category, categories } from './api';
import { texts } from './texts';

const t = texts.categories;

/** Con qué se agrupan los cursos: nombre, dibujo y orden. */
export function Categories({ onClose }: { onClose: () => void }) {
  const say = useSay();
  const [list, error, setList] = useLoad(categories.list, 'categorias');
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [removing, setRemoving] = useState<Category | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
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
        category={editing === 'new' ? null : editing}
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
                  <li key={c.id} className="flex items-center gap-3 px-4 py-2">
                    <span className="border-line grid size-12 shrink-0 place-items-center rounded-lg border bg-white">
                      {c.drawing && <img src={drawing(c.drawing).url} alt="" className="size-10" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold break-words">{c.name}</span>
                      <span className="text-muted text-[15px]">{say(t.courses(c.courses))}</span>
                    </span>
                    <Menu
                      label={t.actions(c.name)}
                      actions={[
                        { label: t.edit, run: () => setEditing(c) },
                        ...(i > 0 ? [{ label: t.up, run: () => move(i, i - 1) }] : []),
                        ...(i < all.length - 1
                          ? [{ label: t.down, run: () => move(i, i + 1) }]
                          : []),
                        { label: t.remove, run: () => setRemoving(c) },
                      ]}
                    />
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => setEditing('new')}>{t.add}</Button>
          <Button look="plain" onClick={onClose}>
            {t.close}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function Edit({
  category,
  onSaved,
  onClose,
}: {
  category: Category | null;
  onSaved: (list: Category[]) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [name, setName] = useState(category?.name ?? '');
  const [picked, setPicked] = useState(category?.drawing ?? null);
  const form = useSubmit(async () =>
    onSaved(await categories.save(category?.id ?? null, { name, drawing: picked })),
  );
  return (
    <Dialog title={category ? t.editTitle : t.addTitle} wide onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-5">
        <Field
          label={t.name}
          hint={category && category.courses > 0 ? say(t.nameHint(category.courses)) : undefined}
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
          <Button look="plain" onClick={onClose}>
            {texts.cancel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
