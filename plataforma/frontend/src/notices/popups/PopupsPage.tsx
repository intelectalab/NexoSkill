import { Plus } from 'lucide-react';
import { useState } from 'react';

import { when } from '../../dates';
import { card } from '../../participation/common';
import { useOpening } from '../../router';
import { Button } from '../../ui/Button';
import { Cut } from '../../ui/Cut';
import { Confirm } from '../../ui/Confirm';
import { Empty } from '../../ui/Empty';
import { Loaded } from '../../ui/Loaded';
import { Menu } from '../../ui/Menu';
import { Notice } from '../../ui/Notice';
import { MenuTitle, PageActions, PageNote } from '../../ui/PageTitle';
import { Select } from '../../ui/Select';
import { Status, type Tone } from '../../ui/Status';
import { Switch } from '../../ui/Switch';
import { useLoad } from '../../ui/useLoad';
import { useSubmit } from '../../ui/useSubmit';
import { type OfficePopup, type PopupInput, type PopupList, popups } from './api';
import { PopupForm } from './PopupForm';
import { reach, texts } from './texts';

const t = texts.page;
const tones: Record<OfficePopup['state'], Tone> = {
  ON: 'ok',
  OFF: 'plain',
  WAITS: 'warn',
  ENDED: 'plain',
};

export function PopupsPage() {
  const [page, error, setPage] = useLoad((signal) => popups.list(signal), 'popups');
  const [writing, setWriting] = useState<{ id: string | null; start: PopupInput | null } | null>(
    null,
  );
  const [removing, setRemoving] = useState<OfficePopup | null>(null);
  const create = () => setWriting({ id: null, start: null });
  useOpening(page !== null, create);
  const add = (
    <Button disabled={page === null} onClick={create}>
      <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.create}
    </Button>
  );
  return (
    <section className="grid gap-6">
      <header>
        <MenuTitle>{t.title}</MenuTitle>
        <PageNote>{t.about}</PageNote>
        <PageActions>{add}</PageActions>
      </header>
      <Loaded value={page} error={error}>
        {({ data, most, total }) =>
          data.length === 0 ? (
            <Empty>{t.empty}</Empty>
          ) : (
            <>
              <Cut shown={data.length} total={total} />
              <ul className="grid gap-4">
                {data.map((popup) => (
                  <li key={popup.id}>
                    <One
                      popup={popup}
                      onChange={setPage}
                      onEdit={() => setWriting({ id: popup.id, start: popup })}
                      onCopy={() =>
                        setWriting({
                          id: null,
                          start: { ...popup, title: t.copyOf(popup.title).slice(0, 160) },
                        })
                      }
                      onRemove={() => setRemoving(popup)}
                    />
                  </li>
                ))}
              </ul>
              {data.length > 1 && <Most most={most} onChange={setPage} />}
            </>
          )
        }
      </Loaded>
      {writing && page && (
        <PopupForm
          {...writing}
          options={page.options}
          onDone={(next) => {
            setPage(next);
            setWriting(null);
          }}
          onClose={() => setWriting(null)}
        />
      )}
      {removing && (
        <Confirm
          title={t.removeTitle(removing.title)}
          detail={t.removeDetail}
          action={t.remove}
          onConfirm={async () => setPage(await popups.remove(removing.id))}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  );
}

function One({
  popup,
  onChange,
  onEdit,
  onCopy,
  onRemove,
}: {
  popup: OfficePopup;
  onChange: (next: PopupList) => void;
  onEdit: () => void;
  onCopy: () => void;
  onRemove: () => void;
}) {
  const on = popup.state !== 'OFF';
  const turn = useSubmit(async () => onChange(await popups.turn(popup.id, !on)));
  return (
    <article className={card}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="grid min-w-0 flex-1 basis-60 gap-1">
          <h2 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xl font-bold break-words">
            {popup.title} <Status tone={tones[popup.state]}>{t.states[popup.state]}</Status>
          </h2>
          <p className="text-muted">{reach(popup)}</p>
          {(popup.from ?? popup.until) && (
            <p className="text-muted">
              {[
                popup.from && popup.state === 'WAITS' && t.from(when(popup.from)),
                popup.until && t.until(when(popup.until)),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>
        <Switch label={on ? t.on : t.off} name={t.turn(popup.title)} on={on} onChange={turn.run} />
        <Button look="plain" onClick={onEdit}>
          {t.edit}
          <span className="sr-only">: {popup.title}</span>
        </Button>
        <Menu
          label={t.more(popup.title)}
          actions={[
            { label: t.copy, run: onCopy },
            { label: t.remove, run: onRemove },
          ]}
        />
      </div>
      {turn.message && <Notice>{turn.message}</Notice>}
    </article>
  );
}

function Most({ most, onChange }: { most: number; onChange: (next: PopupList) => void }) {
  const [wanted, setWanted] = useState(most);
  const form = useSubmit(async () => onChange(await popups.limit(wanted)));
  const numbers = Object.fromEntries(
    Array.from({ length: 10 }, (_, i) => [`${String(i + 1)}`, String(i + 1)]),
  );
  return (
    <div className="flex max-w-xl flex-wrap items-end gap-3">
      <Select
        label={t.most}
        hint={t.mostHint}
        options={{ '0': t.noLimit, ...numbers }}
        value={String(wanted)}
        onChange={(e) => setWanted(Number(e.target.value))}
      />
      {wanted !== most && (
        <Button className="mb-7" onClick={form.run} disabled={form.busy}>
          {texts.form.saveEdit}
        </Button>
      )}
      {form.message && <Notice>{form.message}</Notice>}
    </div>
  );
}
