import { Plus } from 'lucide-react';
import { useState } from 'react';

import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Campus, campuses, timetable } from './schedule';
import { texts } from './scheduleTexts';

const t = texts.campuses;

export function Campuses() {
  const [list, error, setList] = useLoad((signal) => campuses.list(signal), 'campuses');
  const [open, setOpen] = useState<Campus | 'new' | null>(null);
  const [removing, setRemoving] = useState<Campus | null>(null);
  return (
    <section className="grid gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-2">
          <h1 className="text-4xl font-bold">{t.title}</h1>
          <p className="text-muted text-lg">{t.detail}</p>
        </div>
        <Button onClick={() => setOpen('new')}>
          <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.add}
        </Button>
      </header>
      <Loaded value={list} error={error}>
        {(all) =>
          all.length === 0 ? (
            <p className="text-muted text-lg">{t.empty}</p>
          ) : (
            <ul className="divide-line border-line divide-y border-y">
              {all.map((c) => (
                <li
                  key={c.id}
                  className="grid items-center gap-x-8 gap-y-2 py-4 sm:grid-cols-[1fr_1fr_auto]"
                >
                  <div className="grid gap-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <h2 className="text-xl font-bold break-words">{c.name}</h2>
                      {!c.open && (
                        <span className="bg-warn-soft text-warn rounded-full px-3 py-0.5 text-[15px] font-semibold">
                          {t.closed}
                        </span>
                      )}
                    </div>
                    {c.address && <p className="break-words">{c.address}</p>}
                  </div>
                  <div className="text-muted">
                    <p>
                      {t.manager}: {c.manager?.name ?? t.nobody}
                    </p>
                    <p className="flex flex-wrap gap-x-4">
                      {c.capacity !== null && <span>{t.holds(c.capacity)}</span>}
                      <span>{t.uses(c.blocks)}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <Button
                      look="plain"
                      aria-label={`${t.change}: ${c.name}`}
                      onClick={() => setOpen(c)}
                    >
                      {t.change}
                    </Button>
                    <Button
                      look="plain"
                      aria-label={t.removeTitle(c.name)}
                      onClick={() => setRemoving(c)}
                    >
                      {texts.remove}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {open !== null && (
        <CampusForm
          campus={open === 'new' ? null : open}
          onSaved={(next) => {
            setList(next);
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {removing && (
        <Confirm
          title={t.removeTitle(removing.name)}
          detail={t.removeDetail(removing.blocks)}
          action={texts.remove}
          onConfirm={async () => setList(await campuses.remove(removing.id))}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  );
}

function CampusForm({
  campus,
  onSaved,
  onClose,
}: {
  campus: Campus | null;
  onSaved: (next: Campus[]) => void;
  onClose: () => void;
}) {
  const [teachers] = useLoad((signal) => timetable.teachers(signal), 'teachers');
  const [name, setName] = useState(campus?.name ?? '');
  const [address, setAddress] = useState(campus?.address ?? '');
  const [capacity, setCapacity] = useState(campus?.capacity?.toString() ?? '');
  const [manager, setManager] = useState(campus?.manager?.id ?? '');
  const [open, setOpen] = useState(campus?.open ?? true);
  const form = useSubmit(async () => {
    onSaved(
      await campuses.save(campus?.id ?? null, {
        name,
        address,
        capacity,
        open,
        manager_id: manager || null,
      }),
    );
  });
  const people = {
    '': t.nobody,
    // El responsable puede ser un administrador, que no está en la lista de docentes
    ...(campus?.manager ? { [campus.manager.id]: campus.manager.name } : {}),
    ...Object.fromEntries((teachers ?? []).map((p) => [p.id, p.name])),
  };
  return (
    <Dialog title={campus ? t.edit : t.add} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.name}
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={form.fields.name}
        />
        <Field
          label={t.address}
          hint={t.optional}
          maxLength={160}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          error={form.fields.address}
        />
        <Select
          label={t.manager}
          options={people}
          value={manager}
          onChange={(e) => setManager(e.target.value)}
          error={form.fields.manager_id}
        />
        <Field
          label={t.capacity}
          hint={t.optional}
          inputMode="numeric"
          value={capacity}
          onChange={(e) => setCapacity(e.target.value)}
          error={form.fields.capacity}
        />
        <Check checked={open} onChange={(e) => setOpen(e.target.checked)}>
          {t.open}
        </Check>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {texts.save}
          </Button>
          <Button look="plain" onClick={onClose}>
            {texts.cancel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
