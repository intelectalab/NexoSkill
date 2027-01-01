import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { PageNote, PageTitle } from '../ui/PageTitle';
import { when } from '../dates';
import { Tag } from '../participation/common';
import { CopyLink } from '../teachers/CopyLink';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Moodle, moodle } from './api';
import { Plugin } from './Plugin';
import { texts as t } from './texts';
import { Cut } from '../ui/Cut';

/** La administración conecta el Moodle que ya usa. */
export function MoodlePage() {
  const [all, error, setAll] = useLoad(moodle.all, 'moodle');
  const [open, setOpen] = useState<{ kind: 'name' | 'scores' | 'cut'; of: Moodle } | null>(null);
  const close = () => setOpen(null);
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-8">
      <header className="grid gap-2">
        <PageTitle>{t.title}</PageTitle>
        <PageNote>{t.about}</PageNote>
      </header>
      <Steps />
      <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <h2 className="text-2xl font-bold">{t.connected}</h2>
        <Loaded value={all} error={error}>
          {(list) =>
            list.length === 0 ? (
              <Empty>{t.none}</Empty>
            ) : (
              <>
                <ul className="sheet divide-line divide-y">
                  {list.map((m) => (
                    <li key={m.id} className="grid gap-3 py-4 sm:flex sm:items-center">
                      <div className="grid min-w-0 flex-1 gap-1">
                        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="font-bold break-words">{m.name}</span>
                          <Tag ok warn={!m.open}>
                            {m.open ? t.open : t.closed}
                          </Tag>
                        </p>
                        <p className="text-muted break-all">{m.address}</p>
                        <p className="text-muted">
                          {t.activities(m.activities)}.{' '}
                          {m.last_used_at ? t.lastUse(when(m.last_used_at)) : t.neverUsed}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button look="plain" onClick={() => setOpen({ kind: 'scores', of: m })}>
                          {t.scores}
                        </Button>
                        <Button look="plain" onClick={() => setOpen({ kind: 'name', of: m })}>
                          {t.rename}
                        </Button>
                        {m.open ? (
                          <Button look="plain" onClick={() => setOpen({ kind: 'cut', of: m })}>
                            {t.pause}
                          </Button>
                        ) : (
                          <Resume id={m.id} onSaved={setAll} />
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
                <p className="text-muted max-w-[66ch]">{t.names}</p>
              </>
            )
          }
        </Loaded>
      </section>
      <Plugin />
      {open?.kind === 'name' && <Rename of={open.of} onSaved={setAll} onClose={close} />}
      {open?.kind === 'scores' && <Scores of={open.of} onClose={close} />}
      {open?.kind === 'cut' && (
        <Confirm
          title={t.pauseTitle(open.of.name)}
          detail={t.pauseDetail}
          action={t.pause}
          onConfirm={async () => setAll(await moodle.change(open.of.id, { open: false }))}
          onClose={close}
        />
      )}
    </section>
  );
}

function Resume({ id, onSaved }: { id: string; onSaved: (all: Moodle[]) => void }) {
  const form = useSubmit(async () => onSaved(await moodle.change(id, { open: true })));
  return (
    <>
      {form.message && <Notice>{form.message}</Notice>}
      <Button disabled={form.busy} onClick={form.run}>
        {t.resume}
      </Button>
    </>
  );
}

function Steps() {
  const [link, setLink] = useState<{ url: string; hours: number } | null>(null);
  const form = useSubmit(async () => setLink(await moodle.link()));
  const extra = [
    <div key="link" className="grid justify-items-start gap-3">
      {form.message && <Notice>{form.message}</Notice>}
      {link && (
        <div className="grid w-full gap-2">
          <CopyLink key={link.url} url={link.url} />
          <p className="text-muted">{t.whole.once(link.hours)}</p>
        </div>
      )}
      <Button look={link ? 'plain' : 'main'} disabled={form.busy} onClick={() => form.run()}>
        {link ? t.whole.another : t.whole.make}
      </Button>
    </div>,
    <p key="admin" className="text-muted">
      {t.whole.needsAdmin}
    </p>,
    null,
    <p key="may" className="text-muted">
      {t.whole.permissions}
    </p>,
    null,
  ];
  return (
    <section className="border-line bg-surface grid grid-cols-[minmax(0,1fr)] gap-4 rounded-2xl border p-5 sm:p-6">
      <div>
        <h2 className="text-2xl font-bold">{t.whole.title}</h2>
        <p className="text-muted">{t.whole.about}</p>
      </div>
      <ol className="grid grid-cols-[minmax(0,1fr)] gap-5">
        {t.whole.steps.map((step, i) => (
          <li key={step} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 gap-y-2">
            <span aria-hidden="true" className="text-brand-ink text-xl font-bold">
              {i + 1}
            </span>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
              <p className="font-semibold">{step}</p>
              {extra[i]}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Rename({
  of,
  onSaved,
  onClose,
}: {
  of: Moodle;
  onSaved: (all: Moodle[]) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(of.name);
  const form = useSubmit(async () => {
    onSaved(await moodle.change(of.id, { name }));
    onClose();
  });
  return (
    <Dialog title={t.rename} onClose={onClose}>
      <form className="grid gap-5" onSubmit={form.onSubmit}>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.name}
          hint={t.nameHint}
          maxLength={160}
          value={name}
          error={form.fields['name']}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" disabled={form.busy || name.trim() === ''}>
          {t.save}
        </Button>
      </form>
    </Dialog>
  );
}

function Scores({ of, onClose }: { of: Moodle; onClose: () => void }) {
  const [round, setRound] = useState(0);
  const [list, error] = useLoad((signal) => moodle.scores(of.id, signal), String(round));
  const again = useSubmit(async () => {
    await moodle.again(of.id);
    setRound((n) => n + 1);
  });
  const stuck = list?.some((s) => s.problem !== null) === true;
  return (
    <Dialog title={t.scores} onClose={onClose}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {again.message && <Notice>{again.message}</Notice>}
        {round > 0 && <p role="status">{t.sent.asked}</p>}
        <Loaded value={list} error={error}>
          {(all) =>
            all.length === 0 ? (
              <Empty>{t.sent.none}</Empty>
            ) : (
              <>
                <Cut shown={all.length} total={all.total} last />
                <ul className="divide-line divide-y">
                  {all.map((s) => (
                    <li key={s.id} className="grid gap-1 py-3">
                      <p className="flex flex-wrap items-baseline justify-between gap-x-4">
                        <span className="font-semibold">{s.person}</span>
                        <span className={s.state === 'STOPPED' ? 'text-bad font-semibold' : ''}>
                          {s.state === 'DONE' && s.grade !== null
                            ? t.sent.outOf(s.grade)
                            : s.state === 'REVIEW'
                              ? t.sent.review
                              : s.state === 'STOPPED'
                                ? t.sent.stopped
                                : t.sent.waiting}
                        </span>
                      </p>
                      <p className="text-muted">
                        {[s.activity ?? t.sent.unknown, s.at && when(s.at)]
                          .filter(Boolean)
                          .join(', ')}
                      </p>
                      {s.problem && <p className="text-muted break-words">{s.problem}</p>}
                    </li>
                  ))}
                </ul>
              </>
            )
          }
        </Loaded>
        <div className="flex flex-wrap gap-3">
          {stuck && (
            <Button disabled={again.busy} onClick={again.run}>
              {t.sent.again}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
