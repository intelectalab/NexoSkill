import { useState } from 'react';

import { card, Tag } from '../participation/common';
import { currency, money } from '../money';
import { hrefOf } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Connection, sales } from './api';
import { TEST_PAY_PATH, texts } from './texts';

const t = texts.online;

/** La cuenta con la que cobra la institución: conectarla, probarla y quitarla. */
export function Online() {
  const say = useSay();
  const [loaded, error, set] = useLoad(sales.online, 'online');
  const [changing, setChanging] = useState(false);
  const [leaving, setLeaving] = useState(false);
  return (
    <section className={card}>
      <h2 className="text-2xl font-bold">{t.title}</h2>
      <p className="text-muted">{say(t.about)}</p>
      <Loaded value={loaded} error={error}>
        {({ data }) =>
          data === null || changing ? (
            <Keys
              onSaved={(next) => {
                set(next);
                setChanging(false);
              }}
              onClose={data === null ? null : () => setChanging(false)}
            />
          ) : (
            <>
              <div className="grid justify-items-start gap-2">
                <Tag ok warn={!data.live}>
                  {data.live ? t.live : t.trial}
                </Tag>
                <p className="font-semibold">
                  {t.accountOf(t.providers[data.provider ?? 'CULQI'] ?? '')}
                </p>
                <p>
                  {say(
                    data.live
                      ? t.liveNow
                      : data.provider === 'MERCADOPAGO'
                        ? t.awayTrial
                        : t.trialNow,
                  )}
                </p>
                {data.provider === 'MERCADOPAGO' && data.least && data.most && (
                  <p>{t.range(money(data.least), money(data.most))}</p>
                )}
                <p className="text-muted break-all">
                  {data.public_key}
                  <br />
                  {t.secretEnds(data.secret_last)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {!data.live && data.provider !== 'MERCADOPAGO' && (
                  // Sin Link: la página de pago se carga entera
                  <a
                    href={hrefOf(TEST_PAY_PATH)}
                    className="rounded-button bg-brand text-on-brand inline-flex min-h-12 items-center px-6 font-semibold no-underline hover:brightness-110"
                  >
                    {t.test}
                  </a>
                )}
                <Button look="plain" onClick={() => setChanging(true)}>
                  {t.change}
                </Button>
                <Button look="plain" onClick={() => setLeaving(true)}>
                  {t.off}
                </Button>
              </div>
            </>
          )
        }
      </Loaded>
      {leaving && (
        <Confirm
          title={t.offTitle}
          detail={t.offDetail}
          action={t.off}
          onConfirm={async () => set(await sales.disconnect())}
          onClose={() => setLeaving(false)}
        />
      )}
    </section>
  );
}

function Keys({
  onSaved,
  onClose,
}: {
  onSaved: (next: { data: Connection | null }) => void;
  onClose: (() => void) | null;
}) {
  // Fuera del Perú, Culqi no cobra
  const [provider, setProvider] = useState(currency() === 'PEN' ? 'CULQI' : 'MERCADOPAGO');
  const away = provider === 'MERCADOPAGO';
  const [publicKey, setPublicKey] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const form = useSubmit(async () => {
    onSaved(
      await sales.connect(
        away
          ? { provider, secret_key: secretKey }
          : { public_key: publicKey, secret_key: secretKey },
      ),
    );
  });
  return (
    <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
      {currency() === 'PEN' && (
        <Select
          label={t.provider}
          hint={t.choose[provider]}
          options={t.providers}
          value={provider}
          onChange={(e) => {
            setProvider(e.target.value);
            setSecretKey('');
          }}
        />
      )}
      <p>{away ? t.awayWhere : t.where}</p>
      {form.message && <Notice>{form.message}</Notice>}
      {!away && (
        <Field
          label={t.publicKey}
          hint={t.publicHint}
          value={publicKey}
          maxLength={100}
          autoComplete="off"
          spellCheck={false}
          error={form.fields.public_key}
          onChange={(e) => setPublicKey(e.target.value)}
        />
      )}
      <Field
        label={away ? t.accessKey : t.secretKey}
        hint={away ? t.accessHint : t.secretHint}
        type="password"
        value={secretKey}
        maxLength={220}
        // Para que el navegador no ofrezca guardarla como contraseña de la persona
        autoComplete="new-password"
        error={form.fields.secret_key}
        onChange={(e) => setSecretKey(e.target.value)}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={form.busy}>
          {t.connect}
        </Button>
        {onClose && (
          <Button look="plain" onClick={onClose}>
            {texts.cancel}
          </Button>
        )}
      </div>
    </form>
  );
}
