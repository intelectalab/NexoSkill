import { useState } from 'react';

import { day } from '../dates';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { PageNote, PageTitle } from '../ui/PageTitle';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { ownKey, type OwnKey as Own } from './api';
import { texts } from './texts';

const t = texts.own;

/** La cuenta de IA de la institución: conectarla, cambiarla y quitarla. La llave no vuelve del servidor. */
export function OwnKey({ onOpen }: { onOpen: (changes: { ai: boolean }) => void }) {
  const say = useSay();
  const [now, error, setNow] = useLoad(ownKey.show, 'ia');
  const [changing, setChanging] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const take = (next: Own) => {
    setNow(next);
    setChanging(false);
    onOpen({ ai: next.open });
  };
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <Link to="/integraciones" className="text-brand-ink justify-self-start font-semibold">
        {t.back}
      </Link>
      <header className="grid gap-1">
        <PageTitle>{t.title}</PageTitle>
        <PageNote>{say(t.about)}</PageNote>
      </header>
      <Loaded value={now} error={error}>
        {({ data }) => (
          <div className="border-line bg-surface grid max-w-2xl gap-4 rounded-2xl border p-5">
            {data === null || changing ? (
              <Form onSaved={take} onClose={data === null ? null : () => setChanging(false)} />
            ) : (
              <>
                <p className="font-semibold">{t.ends(data.secret_last)}</p>
                <p className="text-muted">{t.since(day(data.connected_at))}</p>
                <p>{t.now}</p>
                <div className="flex flex-wrap gap-3">
                  <Button look="plain" onClick={() => setChanging(true)}>
                    {t.change}
                  </Button>
                  <Button look="plain" onClick={() => setLeaving(true)}>
                    {t.off}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </Loaded>
      {leaving && (
        <Confirm
          title={t.offTitle}
          detail={t.offDetail}
          action={t.off}
          onConfirm={async () => take(await ownKey.disconnect())}
          onClose={() => setLeaving(false)}
        />
      )}
    </section>
  );
}

function Form({
  onSaved,
  onClose,
}: {
  onSaved: (next: Own) => void;
  onClose: (() => void) | null;
}) {
  const say = useSay();
  const [secret, setSecret] = useState('');
  const [limit, setLimit] = useState('300');
  const form = useSubmit(async () => onSaved(await ownKey.connect(secret.trim(), Number(limit))));
  return (
    <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
      <p>{t.where}</p>
      {form.message && <Notice>{form.message}</Notice>}
      <Field
        label={t.key}
        hint={t.keyHint}
        type="password"
        value={secret}
        maxLength={300}
        // Para que el navegador no ofrezca guardarla como contraseña de la persona
        autoComplete="new-password"
        error={form.fields.secret_key}
        onChange={(e) => setSecret(e.target.value)}
      />
      <Field
        label={say(texts.limit)}
        hint={t.limitHint}
        type="number"
        min={0}
        inputMode="numeric"
        value={limit}
        error={form.fields.teacher_limit}
        onChange={(e) => setLimit(e.target.value)}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={form.busy}>
          {form.busy ? t.trying : t.connect}
        </Button>
        {onClose && (
          <Button look="plain" onClick={onClose}>
            {texts.shop.cancel}
          </Button>
        )}
      </div>
    </form>
  );
}
