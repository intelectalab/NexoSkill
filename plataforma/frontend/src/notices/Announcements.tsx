import { Plus } from 'lucide-react';
import { useState } from 'react';

import { courses } from '../courses/api';
import { fromLocal, when } from '../dates';
import type { Role } from '../institution/api';
import { card, PlainText, Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Announcement, notices } from './api';
import { texts } from './texts';

const t = texts.list;
const f = texts.form;

function One({ item, onRemove }: { item: Announcement; onRemove?: () => void }) {
  return (
    <article className={card}>
      <header className="grid gap-1">
        <h2 className="text-xl font-bold break-words">{item.title}</h2>
        <p className="text-muted flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px]">
          <Tag>{item.audience === 'COURSE' ? item.course : t.for[item.audience]}</Tag>
          <span>{item.author}</span>
          <span>{when(item.at)}</span>
        </p>
      </header>
      <PlainText text={item.body} />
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

/** Los tres últimos, para el inicio. */
export function LatestAnnouncements() {
  const [list, error] = useLoad((signal) => notices.announcements(signal), 'latest');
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
            <p className="text-muted">{t.empty}</p>
          ) : (
            <>
              {all.slice(0, 3).map((a) => (
                <One key={a.id} item={a} />
              ))}
            </>
          )
        }
      </Loaded>
    </section>
  );
}

export function Announcements({ role }: { role: Role }) {
  const [list, error, setList] = useLoad((signal) => notices.announcements(signal), 'all');
  const [writing, setWriting] = useState(false);
  const [removing, setRemoving] = useState<Announcement | null>(null);
  return (
    <section className="grid gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-4xl font-bold">{t.title}</h1>
        {(role === 'TEACHER' || role === 'COORDINATOR') && (
          <Button onClick={() => setWriting(true)}>
            <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.create}
          </Button>
        )}
      </header>
      <Loaded value={list} error={error}>
        {(all) =>
          all.length === 0 ? (
            <p className="text-muted text-lg">{t.empty}</p>
          ) : (
            <>
              {all.map((a) => (
                <One key={a.id} item={a} onRemove={() => setRemoving(a)} />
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
  const options: Record<string, string> = {
    ...(admin ? f.groups : {}),
    ...Object.fromEntries((mine ?? []).map((c) => [c.id, c.title])),
  };
  const who = chosen || Object.keys(options)[0] || '';
  const form = useSubmit(async () => {
    const group = who in f.groups;
    onDone(
      await notices.announce({
        title,
        body,
        audience: group ? who : null,
        course_id: group ? null : who,
        until: fromLocal(until),
        email,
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
          <TextArea
            label={f.body}
            rows={5}
            maxLength={4000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            error={form.fields.body}
          />
          <Select
            label={f.who}
            options={options}
            value={who}
            onChange={(e) => setChosen(e.target.value)}
            error={form.fields.course_id ?? form.fields.audience}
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
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={form.busy}>
              {f.submit}
            </Button>
            <Button look="plain" onClick={onClose}>
              {f.cancel}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
