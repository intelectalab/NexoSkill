import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { PageTitle } from '../ui/PageTitle';
import { Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Ours, type Registry, type Tool, type ToolInput, tools } from './api';
import { texts as t } from './texts';

type Open = { kind: 'edit' | 'ours' | 'pause'; tool: Tool } | { kind: 'new' };

/** La administración registra otras plataformas que se abren desde un curso. */
export function ToolsPage() {
  const [turn, setTurn] = useState(0);
  const [all, error, setAll] = useLoad(tools.all, String(turn));
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  return (
    <section className="grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-2">
          <PageTitle>{t.title}</PageTitle>
          <p className="text-muted max-w-[66ch]">{t.about}</p>
        </div>
        <Button onClick={() => setOpen({ kind: 'new' })}>{t.add}</Button>
      </header>
      <Loaded value={all} error={error}>
        {({ ours, tools: list }) => (
          <>
            {list.length === 0 ? (
              <Empty>{t.none}</Empty>
            ) : (
              <ul className="sheet divide-line divide-y">
                {list.map((tool) => (
                  <Row key={tool.id} tool={tool} onOpen={setOpen} onSaved={setAll} />
                ))}
              </ul>
            )}
            {open?.kind === 'ours' && <Values ours={ours} tool={open.tool} onClose={close} />}
          </>
        )}
      </Loaded>
      {(open?.kind === 'new' || open?.kind === 'edit') && (
        <Edit
          tool={open.kind === 'edit' ? open.tool : null}
          onSaved={() => {
            setTurn((n) => n + 1);
            close();
          }}
          onClose={close}
        />
      )}
      {open?.kind === 'pause' && (
        <Confirm
          title={t.pauseTitle(open.tool.name)}
          detail={t.pauseDetail}
          action={t.pause}
          onConfirm={async () => setAll(await tools.change(open.tool.id, { open: false }))}
          onClose={close}
        />
      )}
    </section>
  );
}

function Row({
  tool,
  onOpen,
  onSaved,
}: {
  tool: Tool;
  onOpen: (open: Open) => void;
  onSaved: (all: Registry) => void;
}) {
  const resume = useSubmit(async () => onSaved(await tools.change(tool.id, { open: true })));
  return (
    <li className="grid gap-3 py-4 sm:flex sm:items-center">
      <div className="grid min-w-0 flex-1 gap-1">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-bold break-words">{tool.name}</span>
          <Tag ok warn={!tool.open}>
            {tool.open ? t.open : t.closed}
          </Tag>
        </p>
        <p className="text-muted break-all">{tool.launch_url}</p>
        <p className="text-muted">
          {[
            t.uses(tool.uses),
            tool.sends_names ? t.withNames : t.withoutNames,
            tool.keys_url === '' && t.noScores,
          ]
            .filter(Boolean)
            .join('. ')}
        </p>
        {resume.message && <Notice>{resume.message}</Notice>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button look="plain" onClick={() => onOpen({ kind: 'ours', tool })}>
          {t.ours.button}
        </Button>
        <Button look="plain" onClick={() => onOpen({ kind: 'edit', tool })}>
          {t.edit}
        </Button>
        {tool.open ? (
          <Button look="plain" onClick={() => onOpen({ kind: 'pause', tool })}>
            {t.pause}
          </Button>
        ) : (
          <Button disabled={resume.busy} onClick={resume.run}>
            {t.resume}
          </Button>
        )}
      </div>
    </li>
  );
}

function Values({ ours, tool, onClose }: { ours: Ours; tool: Tool; onClose: () => void }) {
  const [copied, setCopied] = useState<string | null>(null);
  const values = { ...ours, client_id: tool.id };
  return (
    <Dialog title={t.ours.title(tool.name)} onClose={onClose}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <p className="text-muted">{t.ours.about}</p>
        {(Object.keys(t.ours.names) as (keyof typeof t.ours.names)[]).map((key) => (
          <div key={key} className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <Field
                label={t.ours.names[key]}
                value={values[key]}
                readOnly
                onFocus={(e) => e.target.select()}
              />
            </div>
            <Button
              look="plain"
              aria-label={`${t.ours.copy}: ${t.ours.names[key]}`}
              onClick={() =>
                void navigator.clipboard.writeText(values[key]).then(
                  () => setCopied(key),
                  () => undefined,
                )
              }
            >
              <span aria-live="polite">{copied === key ? t.ours.copied : t.ours.copy}</span>
            </Button>
          </div>
        ))}
        <Button look="plain" className="justify-self-start" onClick={onClose}>
          {t.ours.close}
        </Button>
      </div>
    </Dialog>
  );
}

function Edit({
  tool,
  onSaved,
  onClose,
}: {
  tool: Tool | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const f = t.form;
  const [v, setV] = useState<ToolInput>({
    name: tool?.name ?? '',
    login_url: tool?.login_url ?? '',
    launch_url: tool?.launch_url ?? '',
    keys_url: tool?.keys_url ?? '',
    sends_names: tool?.sends_names ?? false,
  });
  const form = useSubmit(async () => {
    await (tool ? tools.change(tool.id, v) : tools.add(v));
    onSaved();
  });
  const address = (key: 'login_url' | 'launch_url' | 'keys_url', label: string, hint?: string) => (
    <Field
      label={label}
      hint={hint}
      inputMode="url"
      placeholder="https://"
      maxLength={1000}
      value={v[key]}
      error={form.fields[key]}
      onChange={(e) => setV({ ...v, [key]: e.target.value })}
    />
  );
  return (
    <Dialog title={tool ? f.edit : f.create} onClose={onClose}>
      <form className="grid grid-cols-[minmax(0,1fr)] gap-5" onSubmit={form.onSubmit} noValidate>
        <p className="text-muted">{f.about}</p>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={f.name}
          hint={f.nameHint}
          maxLength={160}
          value={v.name}
          error={form.fields.name}
          onChange={(e) => setV({ ...v, name: e.target.value })}
        />
        {address('login_url', f.login)}
        {address('launch_url', f.launch)}
        {address('keys_url', f.keys, f.keysHint)}
        <Check
          checked={v.sends_names}
          onChange={(e) => setV({ ...v, sends_names: e.target.checked })}
        >
          <span className="font-semibold">{f.names}</span>
          <span className="text-muted block">{f.namesHint}</span>
        </Check>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {f.save}
          </Button>
          <Button look="plain" onClick={onClose}>
            {f.cancel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
