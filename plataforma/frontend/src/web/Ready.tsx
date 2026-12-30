import { type ReactNode, useEffect, useRef, useState } from 'react';

import type { Institution } from '../institution/api';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Design, type Page, type Section, type Stock, web } from './api';
import { presetsFor, withPreset } from './presets';
import { PublicPage } from './PublicPage';
import { texts } from './texts';

const t = texts.ready;
/** Ancho con que se dibuja la muestra antes de achicarla: el de una computadora. */
const WIDE = 1100;

/** Tu página con ese diseño, chiquita: con tu logo, tus colores y lo que ya escribiste. */
function Small({ owner, page, stock }: { owner: Institution; page: Page; stock: Stock }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.25);
  useEffect(() => {
    const at = box.current;
    if (!at || !('ResizeObserver' in window)) return;
    // La ventana se abre después de dibujarse: se mide cuando ya tiene su ancho
    const watch = new ResizeObserver(() => {
      if (at.clientWidth) setScale(at.clientWidth / WIDE);
    });
    watch.observe(at);
    return () => watch.disconnect();
  }, []);
  return (
    <div
      ref={box}
      inert
      aria-hidden="true"
      className="border-line bg-surface relative h-72 overflow-hidden rounded-xl border"
    >
      <div
        className="origin-top-left"
        style={{ width: WIDE, transform: `scale(${String(scale)})` }}
      >
        <PublicPage
          thumb
          preview
          owner={owner}
          page={page}
          stock={stock}
          onAsk={() => undefined}
          onBuy={() => undefined}
          onEnter={() => undefined}
          onLegal={() => undefined}
        />
      </div>
    </div>
  );
}

/** Empezar con una página lista, o con una que guardaste. */
export function Ready({
  owner,
  page,
  stock,
  onUse,
  onClose,
}: {
  owner: Institution;
  page: Page;
  stock: Stock;
  onUse: (sections: Section[]) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'ready' | 'mine'>('ready');
  const [designs, error, setDesigns] = useLoad(web.designs, 'designs');
  const [name, setName] = useState('');
  const [kept, setKept] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Design | null>(null);
  const keep = useSubmit(async () => {
    setDesigns(
      await web.keep({ kind: 'PAGE', name: name.trim(), body: { sections: page.sections } }),
    );
    setKept(t.kept(name.trim()));
    setName('');
  });
  const one = (
    key: string,
    title: string,
    about: string | null,
    sections: Section[],
    extra?: ReactNode,
  ) => (
    <li key={key} className="grid content-start gap-2">
      <Small owner={owner} page={{ ...page, sections }} stock={stock} />
      <p className="leading-tight">
        <b className="break-words">{title}</b>
        {about && <span className="text-muted block">{about}</span>}
      </p>
      <span className="flex flex-wrap items-center gap-3">
        <Button look="plain" aria-label={t.use(title)} onClick={() => onUse(sections)}>
          {texts.ready.use('').replace(' «»', '')}
        </Button>
        {extra}
      </span>
    </li>
  );
  const grid = 'grid gap-6 sm:grid-cols-2 lg:grid-cols-3';
  return (
    <Dialog title={t.title} size="full" onClose={onClose}>
      <div className="grid gap-5">
        <div role="tablist" className="border-line flex border-b">
          {(['ready', 'mine'] as const).map((which) => (
            <button
              key={which}
              type="button"
              role="tab"
              aria-selected={tab === which}
              onClick={() => setTab(which)}
              className="aria-selected:border-brand-ink min-h-12 border-b-4 border-transparent px-4 font-semibold"
            >
              {t.tabs[which]}
            </button>
          ))}
        </div>
        {tab === 'ready' ? (
          <>
            <p>{t.about}</p>
            <ul className={grid}>
              {presetsFor(owner.level).map((preset) => {
                const [title = '', about = ''] = t.pages[preset.id] ?? [];
                return one(preset.id, title, about, withPreset(page, preset, stock));
              })}
            </ul>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-0 flex-1 basis-64">
                <Field
                  label={t.keepLabel}
                  value={name}
                  maxLength={60}
                  error={keep.fields.name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <Button disabled={keep.busy || name.trim() === ''} onClick={keep.run}>
                {t.keep}
              </Button>
            </div>
            {keep.message && <Notice>{keep.message}</Notice>}
            <p role="status" className={kept ? 'text-ok font-semibold' : 'sr-only'}>
              {kept}
            </p>
            <Loaded value={designs} error={error}>
              {({ data }) => {
                const mine = data.filter((d) => d.kind === 'PAGE');
                return mine.length === 0 ? (
                  <p>{t.none}</p>
                ) : (
                  <>
                    <p className="text-muted">{t.mineAbout}</p>
                    <ul className={grid}>
                      {mine.map((design) =>
                        one(
                          design.id,
                          design.name,
                          null,
                          design.body.sections,
                          <button
                            type="button"
                            aria-label={t.remove(design.name)}
                            onClick={() => setRemoving(design)}
                            className="text-bad min-h-11 font-semibold underline"
                          >
                            {t.removeYes}
                          </button>,
                        ),
                      )}
                    </ul>
                  </>
                );
              }}
            </Loaded>
          </>
        )}
      </div>
      {removing && (
        <Confirm
          title={`¿${t.remove(removing.name)}?`}
          detail={t.removeDetail}
          action={t.removeYes}
          onConfirm={async () => setDesigns(await web.drop(removing.id))}
          onClose={() => setRemoving(null)}
        />
      )}
    </Dialog>
  );
}
