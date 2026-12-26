import { useState } from 'react';

import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { agenda } from './api';
import { texts } from './texts';

const t = texts.connect;

/** El enlace secreto para ver el calendario en Google, Outlook o Apple. */
export function Connect({ onClose }: { onClose: () => void }) {
  const [link, error, setLink] = useLoad((signal) => agenda.link(signal), 'link');
  const [asking, setAsking] = useState<'renew' | 'stop' | null>(null);
  const [copied, setCopied] = useState(false);
  const make = useSubmit(async () => {
    setLink(await agenda.renewLink());
    setCopied(false);
  });
  if (asking)
    return (
      <Confirm
        title={asking === 'renew' ? t.renew : t.stop}
        detail={asking === 'renew' ? t.renewDetail : t.stopDetail}
        action={asking === 'renew' ? t.renew : t.stop}
        onConfirm={async () => {
          if (asking === 'renew') setLink(await agenda.renewLink());
          else {
            await agenda.removeLink();
            setLink({ url: null });
          }
          setCopied(false);
        }}
        onClose={() => setAsking(null)}
      />
    );
  return (
    <Dialog wide title={t.title} onClose={onClose}>
      <div className="grid gap-5">
        <section className="border-line grid gap-3 rounded-2xl border p-4">
          <h3 className="text-lg font-bold">{t.link}</h3>
          <p className="text-muted">{t.about}</p>
          {make.message && <Notice>{make.message}</Notice>}
          <Loaded value={link} error={error}>
            {({ url }) =>
              url === null ? (
                <Button className="justify-self-start" disabled={make.busy} onClick={make.run}>
                  {t.make}
                </Button>
              ) : (
                <div className="grid gap-3">
                  <Field
                    label={t.url}
                    hint={t.secret}
                    readOnly
                    value={url}
                    onFocus={(e) => e.target.select()}
                  />
                  <div className="flex flex-wrap gap-3">
                    <Button
                      onClick={() =>
                        void navigator.clipboard.writeText(url).then(
                          () => setCopied(true),
                          () => undefined,
                        )
                      }
                    >
                      <span aria-live="polite">{copied ? t.copied : t.copy}</span>
                    </Button>
                    <Button look="plain" onClick={() => setAsking('renew')}>
                      {t.renew}
                    </Button>
                    <Button look="plain" onClick={() => setAsking('stop')}>
                      {t.stop}
                    </Button>
                  </div>
                  <details>
                    <summary className="text-brand-ink min-h-11 cursor-pointer content-center font-semibold">
                      {t.how}
                    </summary>
                    <dl className="grid gap-2">
                      {Object.entries(t.steps).map(([name, how]) => (
                        <div key={name}>
                          <dt className="font-semibold">{name}</dt>
                          <dd className="text-muted">{how}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                </div>
              )
            }
          </Loaded>
        </section>
        <Button look="plain" className="justify-self-start" onClick={onClose}>
          {t.close}
        </Button>
      </div>
    </Dialog>
  );
}
