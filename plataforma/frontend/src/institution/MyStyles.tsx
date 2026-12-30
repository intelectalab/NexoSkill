import { X } from 'lucide-react';
import { useState } from 'react';

import type { FullStyle } from '../theme/presets';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { web } from '../web/api';
import { texts as look } from './lookTexts';
import { type Put, StyleCard } from './StyleEditor';

const t = {
  mine: 'Mis estilos',
  none: 'Guarda tus colores y tu letra con un nombre, y vuelve a ellos cuando quieras.',
  shared: 'Preparados por NexoSkill',
  name: 'Nombre del estilo',
  keep: 'Guardar este estilo',
  kept: (name: string) => `«${name}» quedó en tus estilos.`,
  remove: (name: string) => `Quitar «${name}»`,
};

/** Los estilos que guardó la institución, y los que el equipo dejó para todas. */
export function MyStyles({ draft, put }: { draft: FullStyle; put: Put }) {
  const [designs, error, setDesigns] = useLoad(web.designs, 'designs');
  const [name, setName] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const keep = useSubmit(async () => {
    const { brand_color, style, look } = draft;
    setDesigns(
      await web.keep({ kind: 'STYLE', name: name.trim(), body: { brand_color, style, look } }),
    );
    setDone(t.kept(name.trim()));
    setName('');
  });
  const mine = (designs?.data ?? []).filter((d) => d.kind === 'STYLE');
  const grid = 'grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2.5';
  return (
    <div className="grid gap-3">
      {error && <Notice>{error}</Notice>}
      {(designs?.shared.length ?? 0) > 0 && (
        <>
          <h3 className="text-lg font-bold">{t.shared}</h3>
          <ul className={grid}>
            {designs?.shared.map((one) => (
              <li key={one.id} className="grid">
                <StyleCard
                  title={one.name}
                  preset={one}
                  onPick={() =>
                    put(
                      { brand_color: one.brand_color, style: one.style, look: one.look },
                      look.picked(one.name),
                    )
                  }
                />
              </li>
            ))}
          </ul>
        </>
      )}
      <h3 className="text-lg font-bold">{t.mine}</h3>
      {mine.length === 0 ? (
        <p className="text-muted">{t.none}</p>
      ) : (
        <ul className={grid}>
          {mine.map(
            (one) =>
              one.kind === 'STYLE' && (
                <li key={one.id} className="relative grid">
                  <StyleCard
                    title={one.name}
                    preset={one.body}
                    onPick={() => put(one.body, look.picked(one.name))}
                  />
                  <button
                    type="button"
                    aria-label={t.remove(one.name)}
                    onClick={() => void web.drop(one.id).then(setDesigns, () => undefined)}
                    className="bg-surface border-line absolute -top-2 -right-2 grid size-8 place-items-center rounded-full border"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                </li>
              ),
          )}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-52">
          <Field
            label={t.name}
            value={name}
            maxLength={60}
            error={keep.fields.name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <Button look="plain" disabled={keep.busy || name.trim() === ''} onClick={keep.run}>
          {t.keep}
        </Button>
      </div>
      {keep.message && <Notice>{keep.message}</Notice>}
      <p role="status" className={done ? 'text-ok font-semibold' : 'sr-only'}>
        {done}
      </p>
    </div>
  );
}
