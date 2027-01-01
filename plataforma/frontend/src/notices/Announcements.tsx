import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { Check as CheckIcon, Plus } from 'lucide-react';
import { MenuTitle } from '../ui/PageTitle';
import { useState } from 'react';

import { type Category, categories, courses } from '../courses/api';
import { fromLocal, when } from '../dates';
import type { Role } from '../institution/api';
import { card, Tag } from '../participation/common';
import { useMay } from '../permissions';
import { navigate, useOpening } from '../router';
import { Pager } from '../support/Tabs';
import { useFeature } from '../template';
import { type Level, levelOfStudents } from '../theme/level';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { texts as listTexts } from '../ui/listTexts';
import { Loaded } from '../ui/Loaded';
import { More } from '../ui/More';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { Select } from '../ui/Select';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Announcement, notices } from './api';
import { Goes } from './Goes';
import { texts } from './texts';

const t = texts.list;
const f = texts.form;

function One({
  item,
  onRemove,
  onChange,
}: {
  item: Announcement;
  onRemove?: (() => void) | undefined;
  onChange: (next: Announcement[]) => void;
}) {
  const [asking, setAsking] = useState(false);
  const ack = useSubmit(async () => onChange(await notices.acknowledge(item.id)));
  const people = t.forCourse[item.audience];
  const target = item.course ?? item.category;
  return (
    <article className={card}>
      <header className="grid gap-1">
        <h2 className="text-xl font-bold break-words">{item.title}</h2>
        <p className="text-muted flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.9375rem]">
          <Tag>
            {target == null ? t.for[item.audience] : `${target}${people && ` · ${people}`}`}
          </Tag>
          <span>{item.author}</span>
          <span className={item.waits ? 'text-warn font-semibold' : ''}>
            {item.waits ? t.from(item.at) : when(item.at)}
          </span>
        </p>
      </header>
      <RichText text={item.body} />
      <Goes to={item.goes_to} text={item.goes_text} />
      {item.mine && item.spoken && <p className="text-muted">{t.spoken(item.spoken)}</p>}
      {ack.message && <Notice>{ack.message}</Notice>}
      {item.acked === false && (
        <Button className="justify-self-start" onClick={ack.run} disabled={ack.busy}>
          {t.ack}
          <span className="sr-only">: {item.title}</span>
        </Button>
      )}
      {item.acked && (
        <p className="text-ok flex items-center gap-2 font-semibold">
          <CheckIcon aria-hidden="true" className="size-5" /> {t.acked}
        </p>
      )}
      {item.acks && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="font-semibold">
            {t.acks(item.acks.done, item.acks.of, item.audience === 'PARENTS')}
          </p>
          {onRemove && item.acks.done < item.acks.of && (
            <Button look="plain" onClick={() => setAsking(true)}>
              {t.missing}
              <span className="sr-only">: {item.title}</span>
            </Button>
          )}
        </div>
      )}
      {asking && <Missing id={item.id} onClose={() => setAsking(false)} />}
      {item.mine && onRemove && (
        <div className="flex flex-wrap items-center gap-3">
          <Button look="plain" onClick={onRemove}>
            {t.remove}
            <span className="sr-only">: {item.title}</span>
          </Button>
          {item.until && <p className="text-muted">{t.until(item.until)}</p>}
        </div>
      )}
    </article>
  );
}

function Missing({ id, onClose }: { id: string; onClose: () => void }) {
  const [list, error, setList] = useLoad((signal) => notices.missing(id, signal), id);
  const [sent, setSent] = useState(false);
  const remind = useSubmit(async () => {
    setList(await notices.remind(id));
    setSent(true);
  });
  return (
    <Dialog title={t.missingTitle} onClose={onClose}>
      <Loaded value={list} error={error}>
        {(all) => (
          <div className="grid gap-4">
            {all.length === 0 ? (
              <p>{t.nobodyMissing}</p>
            ) : (
              <ul className="divide-line divide-y">
                {all.map((f) => (
                  <li key={f.id} className="py-2">
                    <p className="font-semibold break-words">{f.name}</p>
                    {f.family && (
                      <p className="text-muted text-[0.9375rem] break-words">
                        {f.students || t.noStudents}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {remind.message && <Notice>{remind.message}</Notice>}
            <p role="status" className={sent ? 'text-ok font-semibold' : 'sr-only'}>
              {sent && t.reminded}
            </p>
            <div className="flex flex-wrap gap-3">
              {all.length > 0 && !sent && (
                <Button onClick={remind.run} disabled={remind.busy}>
                  {t.remind}
                </Button>
              )}
            </div>
          </div>
        )}
      </Loaded>
    </Dialog>
  );
}

/** Los tres últimos, para el inicio. Los que esperan que confirme van primero. */
export function LatestAnnouncements() {
  const [list, error, setList] = useLoad((signal) => notices.announcements(signal), 'latest');
  const waiting = list?.filter((a) => a.acked === false) ?? [];
  return (
    <section className="grid content-start gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-2xl font-bold">{t.latest}</h2>
        <Link to="/anuncios" className="text-brand-ink font-semibold">
          {t.more}
        </Link>
      </div>
      <Loaded value={list} error={error}>
        {(all) =>
          all.length === 0 ? (
            <Empty>{t.empty}</Empty>
          ) : (
            <>
              {[...waiting, ...all.filter((a) => a.acked !== false)].slice(0, 3).map((a) => (
                <One key={a.id} item={a} onChange={setList} />
              ))}
            </>
          )
        }
      </Loaded>
    </section>
  );
}

/** Arriba del inicio de la familia: en un teléfono, los anuncios quedan muy abajo. */
export function ToConfirm() {
  const [list] = useLoad((signal) => notices.announcements(signal), 'waiting');
  const n = list?.filter((a) => a.acked === false).length ?? 0;
  if (n === 0) return null;
  return (
    <div className="bg-accent text-on-accent flex flex-wrap items-center gap-3 rounded-2xl px-6 py-4">
      <p className="min-w-0 flex-1 basis-60 text-lg font-semibold">{t.waiting(n)}</p>
      <Button onClick={() => navigate('/anuncios')}>{t.goConfirm}</Button>
    </div>
  );
}

interface OfCourse {
  id: string;
  title: string;
  level?: Level | null;
}

/** Cuántos trae el servidor por página. */
const SHOWN = 20;

/** Todos los anuncios o, dentro de un curso, los suyos: ahí el curso ya está elegido. */
export function Announcements({ role, course }: { role: Role; course?: OfCourse }) {
  const [page, setPage] = useState(1);
  const [loaded, error, setAll] = useLoad(
    (signal) => notices.announcementPage(page, course?.id, signal),
    `${course?.id ?? 'all'}/${String(page)}`,
  );
  const list = loaded?.data ?? null;
  // Lo que vuelve al cambiar algo son los primeros de todos: en un curso o en otra página se piden otra vez
  const setList = async (next: Announcement[]) => {
    if (!course && page === 1 && next.length <= SHOWN)
      return setAll({ data: next, total: next.length });
    const again = await notices.announcementPage(page, course?.id);
    // Se retiró el último de esta página
    if (again.data.length === 0 && page > 1) setPage(page - 1);
    else setAll(again);
  };
  const [writing, setWriting] = useState(false);
  const [removing, setRemoving] = useState<Announcement | null>(null);
  const sends = useMay('announcements.send');
  useOpening(sends, () => setWriting(true));
  const add = (role === 'TEACHER' || role === 'COORDINATOR') && sends && (
    <Button onClick={() => setWriting(true)}>
      <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.create}
    </Button>
  );
  return (
    <section className="grid gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        {course ? (
          <h2 className="text-2xl font-bold">{t.title}</h2>
        ) : (
          <MenuTitle>{t.title}</MenuTitle>
        )}
        {add}
      </header>
      <Loaded value={list} error={error}>
        {(all) =>
          all.length === 0 ? (
            <Empty action={add}>{course ? t.emptyCourse : t.empty}</Empty>
          ) : (
            <>
              {[
                ...all.filter((a) => a.acked === false),
                ...all.filter((a) => a.acked !== false),
              ].map((a) => (
                <One
                  key={a.id}
                  item={a}
                  onRemove={sends ? () => setRemoving(a) : undefined}
                  onChange={(next) => void setList(next).catch(() => undefined)}
                />
              ))}
              <p role="status" className="text-muted">
                {listTexts.count(loaded?.total ?? all.length, t.one, t.many)}
              </p>
              <Pager
                page={page}
                pages={Math.ceil((loaded?.total ?? 0) / SHOWN)}
                onChange={setPage}
              />
            </>
          )
        }
      </Loaded>
      {writing && (
        <Write
          admin={role === 'COORDINATOR'}
          fixed={course}
          published={list ?? []}
          onDone={async (next) => {
            await setList(next);
            setWriting(false);
          }}
          onClose={() => setWriting(false)}
        />
      )}
      {removing && (
        <Confirm
          title={t.removeTitle(removing.title)}
          detail={t.removeDetail}
          action={t.remove}
          onConfirm={async () => await setList(await notices.remove(removing.id))}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  );
}

type Place = keyof typeof f.places;

function Write({
  admin,
  fixed,
  published,
  onDone,
  onClose,
}: {
  admin: boolean;
  /** El curso donde se está: no se pregunta para quién. */
  fixed?: OfCourse | undefined;
  /** Los que ya hay, para avisar si otro sale también en una ventana. */
  published: Announcement[];
  onDone: (next: Announcement[]) => Promise<void>;
  onClose: () => void;
}) {
  const [mine] = useLoad<OfCourse[]>(
    (signal) => (fixed ? Promise.resolve([fixed]) : courses.list('', signal)),
    'courses',
  );
  const sorts = useMay('courses.edit') && admin && !fixed;
  // Si no se pueden traer, quedan la institución y cada curso
  const [groups] = useLoad(
    (signal) => (sorts ? categories.list(signal).catch(() => []) : Promise.resolve([])),
    'categories',
  );
  const sells = useFeature('sales');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [chosen, setChosen] = useState('');
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const [email, setEmail] = useState(false);
  const [people, setPeople] = useState('STUDENTS');
  const [ack, setAck] = useState(false);
  const [popup, setPopup] = useState(false);
  const [spoken, setSpoken] = useState('');
  const [wanted, setPlace] = useState<Place>('nowhere');
  const [address, setAddress] = useState('');
  const [says, setSays] = useState('');
  // Con algún curso, suyo o de las que tiene dentro
  const all: Category[] = groups ?? [];
  const some = all.filter((g) => all.some((x) => x.courses > 0 && (x === g || x.parent === g.id)));
  const byCourse = Object.fromEntries((mine ?? []).map((c) => [c.id, c.title]));
  const byCategory = Object.fromEntries(some.map((g) => [g.id, g.path ?? g.name]));
  const options: Record<string, string | Record<string, string>> =
    admin && !fixed
      ? {
          ...f.groups,
          ...(some.length > 0 ? { [f.category]: byCategory } : {}),
          ...(mine?.length ? { [f.course]: byCourse } : {}),
        }
      : byCourse;
  const who = chosen || Object.keys(options)[0] || '';
  const group = who in f.groups;
  const inCategory = who in byCategory;
  const audience = group ? who : people;
  const course = mine?.find((c) => c.id === who);
  const children =
    (levelOfStudents() === 'KINDER' || course?.level === 'KINDER') && audience !== 'TEACHERS';
  // A un niño que entra a su propia pantalla no se le puede pedir
  const asks = !(children && audience === 'STUDENTS');
  // Solo pantallas que tiene quien lo recibe
  const places: Partial<Record<Place, string>> = {
    nowhere: '',
    ...(audience === 'STUDENTS' && course ? { course: `/cursos/${course.id}` } : {}),
    ...(audience === 'STUDENTS' ? { courses: '/cursos' } : {}),
    ...(audience === 'STUDENTS' && sells ? { catalog: '/catalogo' } : {}),
    calendar: '/calendario',
    // Sin escribirla, el servidor dice qué falta: no se publica sin su botón en silencio
    web: address.trim() || 'https://',
  };
  const place = wanted in places ? wanted : 'nowhere';
  const goesTo = places[place] ?? '';
  // El que podría salirle a la misma persona
  const other = published.find(
    (a) =>
      a.popup &&
      (a.audience === 'ALL' || audience === 'ALL' || a.audience === audience) &&
      (group || inCategory || a.course_id === null || a.course_id === who),
  );
  const form = useSubmit(async () => {
    await onDone(
      await notices.announce({
        title,
        body,
        audience,
        course_id: group || inCategory ? null : who,
        category_id: inCategory ? who : null,
        from: fromLocal(from),
        until: fromLocal(until),
        email,
        needs_ack: ack && asks,
        popup,
        spoken: children ? spoken : null,
        goes_to: goesTo || null,
        goes_text: goesTo && place !== 'nowhere' ? says.trim() || f.says[place] : null,
      }),
    );
  });
  return (
    <Dialog title={t.create} onClose={onClose} size="full">
      {mine === null || groups === null ? (
        <p role="status">Abriendo…</p>
      ) : who === '' ? (
        <p>{f.noCourses}</p>
      ) : (
        <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
          {form.message && <Notice>{form.message}</Notice>}
          <Field
            label={f.title}
            value={title}
            maxLength={160}
            onChange={(e) => setTitle(e.target.value)}
            error={form.fields.title}
          />
          <TextEditor
            label={f.body}
            rows={5}
            maxLength={4000}
            value={body}
            onChange={(text) => setBody(text)}
            error={form.fields.body}
          />
          {!fixed && (
            <Select
              label={f.who}
              options={options}
              value={who}
              onChange={(e) => setChosen(e.target.value)}
              error={form.fields.category_id ?? form.fields.course_id ?? form.fields.audience}
            />
          )}
          {!group && (
            <Select
              label={inCategory ? f.inCategory : f.inCourse}
              options={f.people}
              value={people}
              onChange={(e) => setPeople(e.target.value)}
            />
          )}
          {asks && (
            <Check checked={ack} onChange={(e) => setAck(e.target.checked)}>
              {f.ack}
            </Check>
          )}
          {children && (
            <Field
              label={f.spoken}
              hint={f.spokenHint}
              maxLength={80}
              value={spoken}
              onChange={(e) => setSpoken(e.target.value)}
              error={form.fields.spoken}
            />
          )}
          <Check checked={popup} onChange={(e) => setPopup(e.target.checked)}>
            {f.popup}
          </Check>
          {popup && other && (
            <p role="status" className="text-warn font-semibold">
              {f.popupToo(other.title, other.until)}
            </p>
          )}
          <More wrong={['from', 'until', 'goes_to', 'goes_text'].some((k) => k in form.fields)}>
            <Select
              label={f.goes}
              hint={f.goesHint}
              options={Object.fromEntries(
                (Object.keys(places) as Place[]).map((k) => [k, f.places[k]]),
              )}
              value={place}
              onChange={(e) => setPlace(e.target.value as Place)}
            />
            {place === 'web' && (
              <Field
                label={f.address}
                hint={f.addressHint}
                type="url"
                maxLength={500}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                error={form.fields.goes_to}
              />
            )}
            {place !== 'nowhere' && (
              <Field
                label={f.button}
                maxLength={40}
                placeholder={f.says[place]}
                value={says}
                onChange={(e) => setSays(e.target.value)}
                error={form.fields.goes_text}
              />
            )}
            <Field
              label={f.from}
              hint={f.fromHint}
              type="datetime-local"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              error={form.fields.from}
            />
            <Field
              label={f.until}
              hint={f.untilHint}
              type="datetime-local"
              value={until}
              onChange={(e) => setUntil(e.target.value)}
              error={form.fields.until}
            />
            <div>
              <Check checked={email} onChange={(e) => setEmail(e.target.checked)}>
                {f.email}
              </Check>
              <p className="text-muted">{f.emailHint}</p>
            </div>
          </More>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={form.busy}>
              {f.submit}
            </Button>
            <Cancel onClose={onClose}>{f.cancel}</Cancel>
          </div>
        </form>
      )}
    </Dialog>
  );
}
