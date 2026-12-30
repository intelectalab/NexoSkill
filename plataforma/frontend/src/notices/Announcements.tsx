import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { Check as CheckIcon, Plus } from 'lucide-react';
import { MenuTitle } from '../ui/PageTitle';
import { useState } from 'react';

import { courses } from '../courses/api';
import { fromLocal, when } from '../dates';
import type { Role } from '../institution/api';
import { card, Tag } from '../participation/common';
import { useMay } from '../permissions';
import { navigate, useOpening } from '../router';
import { levelOfStudents } from '../theme/level';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { More } from '../ui/More';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { Select } from '../ui/Select';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Announcement, notices } from './api';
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
  return (
    <article className={card}>
      <header className="grid gap-1">
        <h2 className="text-xl font-bold break-words">{item.title}</h2>
        <p className="text-muted flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.9375rem]">
          <Tag>
            {item.course === null
              ? t.for[item.audience]
              : `${item.course}${people && ` · ${people}`}`}
          </Tag>
          <span>{item.author}</span>
          <span>{when(item.at)}</span>
        </p>
      </header>
      <RichText text={item.body} />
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
          <p className="font-semibold">{t.acks(item.acks.done, item.acks.of)}</p>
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
                    <p className="text-muted text-[0.9375rem] break-words">
                      {f.students || t.noStudents}
                    </p>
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

/** Los tres últimos, para el inicio. Los que esperan que la familia confirme van primero. */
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

export function Announcements({ role }: { role: Role }) {
  const [list, error, setList] = useLoad((signal) => notices.announcements(signal), 'all');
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
        <MenuTitle>{t.title}</MenuTitle>
        {add}
      </header>
      <Loaded value={list} error={error}>
        {(all) =>
          all.length === 0 ? (
            <Empty action={add}>{t.empty}</Empty>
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
                  onChange={setList}
                />
              ))}
            </>
          )
        }
      </Loaded>
      {writing && (
        <Write
          admin={role === 'COORDINATOR'}
          onDone={(next) => {
            setList(next);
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
          onConfirm={async () => setList(await notices.remove(removing.id))}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  );
}

function Write({
  admin,
  onDone,
  onClose,
}: {
  admin: boolean;
  onDone: (next: Announcement[]) => void;
  onClose: () => void;
}) {
  const [mine] = useLoad((signal) => courses.list('', signal), 'courses');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [chosen, setChosen] = useState('');
  const [until, setUntil] = useState('');
  const [email, setEmail] = useState(false);
  const [people, setPeople] = useState('STUDENTS');
  const [ack, setAck] = useState(false);
  const [popup, setPopup] = useState(false);
  const [spoken, setSpoken] = useState('');
  const options: Record<string, string> = {
    ...(admin ? f.groups : {}),
    ...Object.fromEntries((mine ?? []).map((c) => [c.id, c.title])),
  };
  const who = chosen || Object.keys(options)[0] || '';
  const group = who in f.groups;
  const audience = group ? who : people;
  const families = audience === 'ALL' || audience === 'PARENTS';
  const course = mine?.find((c) => c.id === who);
  const children = (course?.level ?? levelOfStudents()) === 'KINDER' && audience !== 'TEACHERS';
  const form = useSubmit(async () => {
    onDone(
      await notices.announce({
        title,
        body,
        audience,
        course_id: group ? null : who,
        until: fromLocal(until),
        email,
        needs_ack: ack && families,
        popup,
        spoken: children ? spoken : null,
      }),
    );
  });
  return (
    <Dialog title={t.create} onClose={onClose}>
      {mine === null ? (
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
          <Select
            label={f.who}
            options={options}
            value={who}
            onChange={(e) => setChosen(e.target.value)}
            error={form.fields.course_id ?? form.fields.audience}
          />
          {!group && (
            <Select
              label={f.inCourse}
              options={f.people}
              value={people}
              onChange={(e) => setPeople(e.target.value)}
            />
          )}
          {families && (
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
          <More wrong={form.fields.until !== undefined}>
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
