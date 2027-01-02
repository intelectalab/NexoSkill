import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { X } from 'lucide-react';
import { PageNote, PageTitle } from '../ui/PageTitle';
import { useState } from 'react';

import { PersonPicker } from '../courses/PersonPicker';
import { useOpening } from '../router';
import { useSay } from '../template';
import { Bar } from '../ui/Bar';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { csv, download } from '../ui/csv';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Area, type Areas as All, training } from './api';
import { ENOUGH } from './Assignments';
import { texts } from './texts';

const t = texts.areas;
const rate = ({ ok, total }: { ok: number; total: number }) =>
  total === 0 ? 100 : Math.floor((100 * ok) / total);

type Row = Pick<Area, 'name' | 'people' | 'courses'> & { area: Area | null };
type Open = { kind: 'form' | 'members' | 'remove'; area: Area } | { kind: 'add' } | null;

/** Cada área con sus cursos obligatorios y cuánta gente está al día. */
export function Areas() {
  const say = useSay();
  const [all, error, setAll] = useLoad(training.areas, 'areas');
  const [open, setOpen] = useState<Open>(null);
  const [alert, setAlert] = useState(false);
  const [search, setSearch] = useState('');
  useOpening(all !== null, () => setOpen({ kind: 'add' }));
  const refresh = async () => setAll(await training.areas(new AbortController().signal));
  const excel = useSubmit(async () => {
    const rows = await training.report();
    const r = texts.report;
    download(
      r.file,
      csv([
        r.head,
        ...rows.map((one) => [
          one.area ?? t.rest,
          one.last_name,
          one.first_name,
          one.code ?? '',
          one.email ?? '',
          one.course,
          one.required ? r.yes : r.no,
          `${String(one.percent)}%`,
          r.states[one.state],
          one.done_on ?? '',
          one.due_on,
          one.valid_until ?? '',
        ]),
      ]),
    );
  });
  const add = <Button onClick={() => setOpen({ kind: 'add' })}>{t.add}</Button>;
  return (
    <section className="grid gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <PageTitle>{t.title}</PageTitle>
          <PageNote>{t.detail}</PageNote>
        </div>
        {add}
      </header>
      <Loaded value={all} error={error}>
        {({ data, rest, percent, missing }) => {
          const rows: Row[] = [
            ...data.map((area) => ({ ...area, area })),
            // Quien no tiene área también cuenta: si no, el total no cuadra con las filas
            ...(rest.people > 0 && (rest.courses.length > 0 || data.length > 0)
              ? [{ ...rest, name: t.rest, area: null }]
              : []),
          ];
          const wanted = search.trim().toLowerCase();
          const shown = rows
            .map((row) => ({
              ...row,
              courses: row.courses.filter(
                (c) =>
                  (!alert || rate(c) < ENOUGH) &&
                  (row.name.toLowerCase().includes(wanted) ||
                    c.course.toLowerCase().includes(wanted)),
              ),
            }))
            .filter(
              (row) =>
                row.courses.length > 0 || (!alert && row.name.toLowerCase().includes(wanted)),
            );
          return (
            <>
              <dl className="grid gap-4 sm:grid-cols-2 lg:max-w-2xl">
                <Figure name={t.percent} value={percent === null ? '—' : `${String(percent)}%`} />
                <Figure name={t.missing} value={t.people(missing)} />
              </dl>
              {rows.length === 0 ? (
                <Empty action={add}>{t.empty}</Empty>
              ) : (
                <>
                  <div className="flex flex-wrap items-end gap-3">
                    <div role="group" aria-label={t.filter} className="flex flex-wrap gap-2">
                      {[false, true].map((one) => (
                        <button
                          key={String(one)}
                          type="button"
                          aria-pressed={alert === one}
                          onClick={() => setAlert(one)}
                          className="border-line aria-pressed:bg-brand aria-pressed:text-on-brand aria-pressed:border-brand rounded-button min-h-12 border px-5 font-semibold"
                        >
                          {one ? t.alert : t.all}
                        </button>
                      ))}
                    </div>
                    <div className="min-w-0 flex-1 basis-56">
                      <Field
                        label={say(t.search)}
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </div>
                    <Button look="plain" onClick={excel.run} disabled={excel.busy}>
                      {t.excel}
                    </Button>
                  </div>
                  {excel.message && <Notice>{excel.message}</Notice>}
                  {shown.length === 0 ? (
                    <Empty>{t.noMatch}</Empty>
                  ) : (
                    <Table rows={shown} onOpen={setOpen} />
                  )}
                </>
              )}
            </>
          );
        }}
      </Loaded>
      {open?.kind === 'add' && (
        <AreaForm area={null} onSaved={setAll} onClose={() => setOpen(null)} />
      )}
      {open?.kind === 'form' && (
        <AreaForm area={open.area} onSaved={setAll} onClose={() => setOpen(null)} />
      )}
      {open?.kind === 'members' && (
        <Members
          area={open.area}
          onClose={() => {
            setOpen(null);
            void refresh();
          }}
        />
      )}
      {open?.kind === 'remove' && (
        <Confirm
          title={t.removeTitle(open.area.name)}
          detail={say(t.removeDetail)}
          action={t.remove}
          onConfirm={async () => setAll(await training.removeArea(open.area.id))}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}

const Figure = ({ name, value }: { name: string; value: string }) => (
  <div className="border-box-line bg-box flex flex-col-reverse justify-end gap-1 rounded-2xl border p-5">
    <dt className="text-muted">{name}</dt>
    <dd className="text-3xl leading-tight font-bold tabular-nums">{value}</dd>
  </div>
);

/** En el teléfono cada curso baja debajo de su área: nada se corre hacia el costado. */
function Table({ rows, onOpen }: { rows: Row[]; onOpen: (open: Open) => void }) {
  const say = useSay();
  return (
    <ul className="sheet divide-line divide-y">
      {rows.map(({ name, people, courses, area }) => (
        <li key={area?.id ?? 'rest'} className="grid gap-x-8 gap-y-3 py-5 lg:grid-cols-[18rem_1fr]">
          <div className="grid content-start gap-1">
            <h2 className="text-xl leading-tight font-bold break-words">{name}</h2>
            <p className="text-muted break-words">
              {[t.people(people), area?.responsible?.name].filter(Boolean).join(' · ')}
            </p>
            {area && (
              <p className="flex flex-wrap gap-x-4">
                {(['members', 'form', 'remove'] as const).map((kind) => {
                  const label = { members: t.members, form: t.edit, remove: t.remove }[kind];
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => onOpen({ kind, area })}
                      aria-label={`${label}: ${name}`}
                      className="text-brand-ink min-h-11 font-semibold underline"
                    >
                      {label}
                    </button>
                  );
                })}
              </p>
            )}
          </div>
          {courses.length === 0 ? (
            <p className="text-muted">{say(t.noCourses)}</p>
          ) : (
            <table className="w-full self-start max-sm:block">
              <caption className="sr-only">{name}</caption>
              <thead className="max-sm:sr-only">
                <tr className="text-muted text-left">
                  <th scope="col" className="pr-4 pb-2 font-semibold">
                    {say(t.columns.course)}
                  </th>
                  <th scope="col" className="w-28 pr-4 pb-2 font-semibold">
                    {t.columns.ok}
                  </th>
                  <th scope="col" className="w-56 pb-2 font-semibold">
                    {t.columns.rate}
                  </th>
                </tr>
              </thead>
              <tbody className="max-sm:grid max-sm:grid-cols-1 max-sm:gap-4">
                {courses.map((c) => {
                  const now = rate(c);
                  const low = now < ENOUGH;
                  return (
                    <tr
                      key={c.id}
                      className="align-middle max-sm:grid max-sm:grid-cols-1 max-sm:gap-1"
                    >
                      <th scope="row" className="py-1.5 pr-4 text-left font-normal break-words">
                        {c.course}
                      </th>
                      <td className="py-1.5 pr-4 tabular-nums">{t.of(c.ok, c.total)}</td>
                      <td className="py-1.5">
                        <span className="grid grid-cols-[1fr_auto] items-center gap-3">
                          <Bar label={`${name}: ${c.course}`} value={now} max={100} />
                          <span
                            className={`min-w-24 text-right tabular-nums ${low ? 'text-bad font-semibold' : ''}`}
                          >
                            {t.rate(now, low)}
                          </span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </li>
      ))}
    </ul>
  );
}

function AreaForm({
  area,
  onSaved,
  onClose,
}: {
  area: Area | null;
  onSaved: (next: All) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [name, setName] = useState(area?.name ?? '');
  const [responsible, setResponsible] = useState(area?.responsible ?? null);
  const form = useSubmit(async () => {
    onSaved(
      await training.saveArea(area?.id ?? null, { name, responsible_id: responsible?.id ?? null }),
    );
    onClose();
  });
  return (
    <Dialog title={area ? `${t.edit}: ${area.name}` : t.add} onClose={onClose}>
      <div className="grid gap-5">
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.name}
          value={name}
          maxLength={60}
          error={form.fields.name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="grid gap-1">
          {responsible ? (
            <>
              <p className="font-semibold">{t.responsible}</p>
              <p className="flex flex-wrap items-center gap-x-4">
                <span className="break-words">{responsible.name}</span>
                <button
                  type="button"
                  onClick={() => setResponsible(null)}
                  className="text-brand-ink min-h-11 font-semibold underline"
                >
                  {t.change}
                </button>
              </p>
            </>
          ) : (
            <PersonPicker
              role="TEACHER"
              label={`${t.responsible}. ${say(t.responsibleSearch)}`}
              exclude={[]}
              action={t.choose}
              onPick={(p) => setResponsible({ id: p.id, name: `${p.first_name} ${p.last_name}` })}
            />
          )}
          <p className="text-muted">{t.responsibleHint}</p>
          {form.fields.responsible_id && (
            <p className="text-bad font-semibold">{form.fields.responsible_id}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          <Button onClick={form.run} disabled={form.busy}>
            {texts.save}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </div>
    </Dialog>
  );
}

function Members({ area, onClose }: { area: Area; onClose: () => void }) {
  const [people, error, setPeople] = useLoad(
    (signal) => training.members(area.id, signal),
    area.id,
  );
  const [list, setList] = useState('');
  const [result, setResult] = useState<{ added: number; unknown: string[] } | null>(null);
  const add = async (body: { person_id: string } | { list: string }) => {
    const { data, added, unknown } = await training.addMembers(area.id, body);
    setPeople(data);
    setResult({ added, unknown });
  };
  const paste = useSubmit(async () => {
    await add({ list });
    setList('');
  });
  const [failed, setFailed] = useState(false);
  const attempt = (action: Promise<void>) => {
    setFailed(false);
    action.catch(() => setFailed(true));
  };
  return (
    <Dialog wide title={t.membersOf(area.name)} onClose={onClose}>
      <div className="grid gap-5">
        <PersonPicker
          role="STUDENT"
          label={t.search1}
          exclude={people?.map((p) => p.id) ?? []}
          action={t.addOne}
          onPick={(p) => attempt(add({ person_id: p.id }))}
        />
        <form onSubmit={paste.onSubmit} noValidate className="grid gap-3">
          <TextArea
            label={t.paste}
            hint={t.moves}
            rows={3}
            value={list}
            onChange={(e) => setList(e.target.value)}
          />
          <Button
            type="submit"
            look="plain"
            className="justify-self-start"
            disabled={paste.busy || list.trim() === ''}
          >
            {t.addAll}
          </Button>
        </form>
        {(paste.message ?? failed) && (
          <Notice>{paste.message ?? 'No se pudo guardar. Prueba otra vez.'}</Notice>
        )}
        <p role="status" className={result ? 'text-ok font-semibold' : 'sr-only'}>
          {result && t.added(result.added)}
        </p>
        {result && result.unknown.length > 0 && (
          <p className="bg-warn-soft text-warn rounded-xl p-4 break-words">
            <b>{t.unknown}</b> {result.unknown.join(', ')}
          </p>
        )}
        <Loaded value={people} error={error}>
          {(shown) =>
            shown.length === 0 ? (
              <p>{t.noOne}</p>
            ) : (
              <ul className="sheet divide-line divide-y">
                {shown.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="block font-semibold break-words">
                        {p.last_name}, {p.first_name}
                      </span>
                      <span className="text-muted block break-all">{p.email ?? p.code}</span>
                    </span>
                    <button
                      type="button"
                      aria-label={t.takeOut(`${p.first_name} ${p.last_name}`)}
                      onClick={() => attempt(training.removeMember(area.id, p.id).then(setPeople))}
                      className="hover:bg-soft grid size-11 shrink-0 place-items-center rounded-full"
                    >
                      <X aria-hidden="true" className="size-5" />
                    </button>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </div>
    </Dialog>
  );
}
