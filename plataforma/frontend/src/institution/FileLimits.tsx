import { useState } from 'react';

import { request } from '../http';
import { type Limits, setLimits } from '../limits';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { More } from '../ui/More';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';

const t = {
  title: 'Cuánto puede pesar cada archivo',
  now: (l: Limits) =>
    `Video ${String(l.video)} MB, audio ${String(l.audio)} MB, documento ${String(l.document)} MB e imagen ${String(l.image)} MB.`,
  ceiling: (most: number) =>
    `Lo más que recibe el servidor son ${String(most)} MB por archivo. Para subir ese tope hay que cambiar el servidor: pídeselo a NexoSkill. Un video más largo va mejor con su enlace de YouTube, Vimeo o Bunny.`,
  kinds: {
    video: 'Video, en MB',
    audio: 'Audio, en MB',
    document: 'Documento, en MB',
    image: 'Imagen, en MB',
  } satisfies Record<keyof Limits, string>,
  save: 'Guardar los tamaños',
  saved: 'Guardado.',
};
interface Setup {
  limits: Limits;
  ceiling: number;
}

/** Cuánto pesa lo que se sube, por tipo. Nunca ofrece más de lo que recibe el servidor. */
export function FileLimits({ className }: { className: string }) {
  const [setup, error, setSetup] = useLoad(
    (signal) =>
      request<{ data: Setup }>('GET', '/institution/file-limits', { signal }).then((r) => r.data),
    'file-limits',
  );
  return (
    <section className={className}>
      <h2 className="text-2xl font-bold">{t.title}</h2>
      <Loaded value={setup} error={error}>
        {(shown) => <Sizes setup={shown} onSaved={setSetup} />}
      </Loaded>
    </section>
  );
}

function Sizes({ setup, onSaved }: { setup: Setup; onSaved: (next: Setup) => void }) {
  const [draft, setDraft] = useState<Record<keyof Limits, string>>(() => ({
    video: String(setup.limits.video),
    audio: String(setup.limits.audio),
    document: String(setup.limits.document),
    image: String(setup.limits.image),
  }));
  const [saved, setSaved] = useState(false);
  const form = useSubmit(async () => {
    const { data } = await request<{ data: Setup }>('PUT', '/institution/file-limits', {
      body: draft,
    });
    setLimits(data.limits);
    onSaved(data);
    setSaved(true);
  });
  return (
    <>
      <p>{t.now(setup.limits)}</p>
      <More wrong={Object.keys(form.fields).length > 0}>
        <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
          <p className="text-muted">{t.ceiling(setup.ceiling)}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {(Object.keys(t.kinds) as (keyof Limits)[]).map((kind) => (
              <Field
                key={kind}
                label={t.kinds[kind]}
                inputMode="numeric"
                maxLength={3}
                value={draft[kind]}
                error={form.fields[kind]}
                onChange={(e) => {
                  setDraft({ ...draft, [kind]: e.target.value.replace(/\D/g, '') });
                  setSaved(false);
                }}
              />
            ))}
          </div>
          {form.message && <Notice>{form.message}</Notice>}
          <div className="flex flex-wrap items-center gap-4">
            <Button type="submit" look="plain" disabled={form.busy}>
              {t.save}
            </Button>
            <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
              {saved && t.saved}
            </p>
          </div>
        </form>
      </More>
    </>
  );
}
