import { useState } from 'react';

import { when } from '../dates';
import { hrefOf } from '../router';
import { Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Plugins, type PluginSite, plugin } from './api';
import { texts } from './texts';

const t = texts.plugin;

/** La segunda manera: preguntas sueltas dentro del cuestionario de Moodle, con nuestro plugin. */
export function Plugin() {
  const [all, , setAll] = useLoad(plugin.all, 'plugin');
  const [cut, setCut] = useState<PluginSite | null>(null);
  const [address, setAddress] = useState('');
  const [key, setKey] = useState<string | null>(null);
  const make = useSubmit(async () => {
    setKey((await plugin.key(address)).key);
    setAll(await plugin.all(new AbortController().signal));
  });
  if (!all?.offered) return null;
  const link =
    'text-brand-ink inline-flex min-h-11 items-center font-semibold underline underline-offset-4';
  const extra = [
    <a key="file" href={hrefOf('/api/v1/moodle/plugins/file')} download className={link}>
      {t.download}
    </a>,
    null,
    <form key="key" className="grid justify-items-start gap-3" onSubmit={make.onSubmit}>
      {make.message && <Notice>{make.message}</Notice>}
      <div className="w-full max-w-lg">
        <Field
          label={t.address}
          hint={t.addressHint}
          type="url"
          placeholder="https://"
          maxLength={255}
          value={address}
          error={make.fields.address}
          onChange={(e) => setAddress(e.target.value)}
        />
      </div>
      <Button type="submit" look={key ? 'plain' : 'main'} disabled={make.busy || address === ''}>
        {t.make}
      </Button>
      {key && (
        <div className="grid w-full gap-3">
          <Field label={t.ours} value={all.address} readOnly onFocus={(e) => e.target.select()} />
          <Field label={t.key} value={key} readOnly onFocus={(e) => e.target.select()} />
          <p className="text-muted">{t.once}</p>
        </div>
      )}
    </form>,
    null,
  ];
  return (
    <section className="border-line bg-surface grid grid-cols-[minmax(0,1fr)] gap-4 rounded-2xl border p-5 sm:p-6">
      <div>
        <h2 className="text-2xl font-bold">{t.title}</h2>
        <p className="text-muted max-w-[66ch]">{t.about}</p>
      </div>
      <ol className="grid grid-cols-[minmax(0,1fr)] gap-5">
        {t.steps.map((step, i) => (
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
      {all.sites.length > 0 && (
        <ul className="divide-line border-line divide-y border-t">
          {all.sites.map((s) => (
            <li key={s.id} className="grid gap-3 py-4 sm:flex sm:items-center">
              <div className="grid min-w-0 flex-1 gap-1">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-bold break-all">{s.address}</span>
                  <Tag ok warn={!s.open}>
                    {s.open ? texts.open : texts.closed}
                  </Tag>
                </p>
                <p className="text-muted">
                  {s.last_used_at ? t.lastUse(when(s.last_used_at)) : t.never}
                  {s.moodle && `. Moodle ${s.moodle}`}
                </p>
              </div>
              {s.open ? (
                <Button look="plain" onClick={() => setCut(s)}>
                  {texts.pause}
                </Button>
              ) : (
                <Resume id={s.id} onSaved={setAll} />
              )}
            </li>
          ))}
        </ul>
      )}
      {cut && (
        <Confirm
          title={texts.pauseTitle(cut.address)}
          detail={t.pauseDetail}
          action={texts.pause}
          onConfirm={async () => setAll(await plugin.open(cut.id, false))}
          onClose={() => setCut(null)}
        />
      )}
    </section>
  );
}

function Resume({ id, onSaved }: { id: string; onSaved: (all: Plugins) => void }) {
  const form = useSubmit(async () => onSaved(await plugin.open(id, true)));
  return (
    <>
      {form.message && <Notice>{form.message}</Notice>}
      <Button disabled={form.busy} onClick={form.run}>
        {texts.resume}
      </Button>
    </>
  );
}
