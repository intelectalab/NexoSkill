import { useState } from 'react';

import { PhotoField } from '../institution/PhotoField';
import { card } from '../participation/common';
import { hrefOf, isByPath } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { sales, type WebSetup } from './api';
import { texts, WEB_PATH } from './texts';

const t = texts.web;

/** La página que cualquiera abre para ver los cursos: se enciende y se presenta aquí. */
export function WebSettings() {
  const [setup, error, setSetup] = useLoad(sales.web, 'web');
  return (
    <Loaded value={setup} error={error}>
      {(shown) => <Form setup={shown} onSaved={setSetup} />}
    </Loaded>
  );
}

function Form({ setup, onSaved }: { setup: WebSetup; onSaved: (next: WebSetup) => void }) {
  const say = useSay();
  const [draft, setDraft] = useState({
    open: setup.open,
    intro: setup.intro ?? '',
    whatsapp: setup.whatsapp ?? '',
  });
  const [saved, setSaved] = useState(false);
  const form = useSubmit(async () => {
    onSaved(await sales.openWeb(draft));
    setSaved(true);
  });
  const change = (next: Partial<typeof draft>) => {
    setDraft((now) => ({ ...now, ...next }));
    setSaved(false);
  };
  const address = `${location.host}${isByPath() ? hrefOf('') : ''}${WEB_PATH}`;
  return (
    <form onSubmit={form.onSubmit} noValidate className={`${card} max-w-3xl`}>
      <h2 className="text-2xl font-bold">{say(t.title)}</h2>
      <p className="text-muted">{say(t.about)}</p>
      {form.message && <Notice>{form.message}</Notice>}
      <Check checked={draft.open} onChange={(e) => change({ open: e.target.checked })}>
        {t.open}
      </Check>
      {setup.open && (
        <p className="grid gap-1">
          <span>{t.address}</span>
          <a
            href={hrefOf(WEB_PATH)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand-ink min-h-11 font-semibold break-all underline"
          >
            {address}
          </a>
        </p>
      )}
      <TextEditor
        size="full"
        label={t.intro}
        hint={t.introHint}
        rows={4}
        maxLength={10000}
        value={draft.intro}
        error={form.fields.intro}
        onChange={(text) => change({ intro: text })}
      />
      <Field
        label={t.whatsapp}
        hint={t.whatsappHint}
        type="tel"
        maxLength={20}
        value={draft.whatsapp}
        error={form.fields.whatsapp}
        onChange={(e) => change({ whatsapp: e.target.value })}
      />
      <PhotoField
        photo={setup.photo}
        path="/sales/web/photo"
        label={t.photo}
        hint={t.photoHint}
        alt={t.photoAlt}
        onSaved={(photo) => onSaved({ ...setup, photo })}
      />
      <p>
        {say(t.featured)}{' '}
        <Link to="/ventas/precios" className="text-brand-ink font-semibold underline">
          {say(t.prices)}
        </Link>
        .
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={form.busy}>
          {texts.save}
        </Button>
        <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
          {saved && texts.saved}
        </p>
      </div>
    </form>
  );
}
