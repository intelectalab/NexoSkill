import { Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { when } from '../dates';
import { SignAgain } from '../institution/SignAgain';
import { Button } from './Button';
import { Dialog } from './Dialog';
import type { SavePage } from './saving';
import { saveTexts as t } from './saveTexts';

/** Lo que dura «Guardado» antes de irse. */
const SEEN = 3000;

/**
 * «Guardar cambios»: apagado si no hay nada que guardar, encendido apenas se toca algo. Al lado dice cómo salió. Es el
 * mismo en todas las pantallas que se guardan con él.
 */
export function SaveButton({
  page,
  onWrong,
}: {
  page: SavePage;
  /** Algo quedó mal escrito: por si hay que abrir la parte donde está. */
  onWrong?: () => void;
}) {
  const place = useRef<HTMLDivElement>(null);
  const { state, message, dirty } = page;
  const saving = state === 'saving';
  const wrong = page.wrong && !saving && state !== 'failed';
  const run = async () => {
    if (await page.save()) return;
    if (!page.wrong) return;
    onWrong?.();
    // El campo puede estar lejos, o recién abrirse: se va hasta él
    setTimeout(() => {
      const around = place.current?.closest('dialog, main') ?? document;
      const field = around.querySelector<HTMLElement>('[aria-invalid="true"]');
      field?.focus();
      field?.scrollIntoView({ block: 'center' });
    });
  };
  return (
    <div ref={place} className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <Button disabled={!dirty || saving} onClick={() => void run()}>
        {saving ? t.saving : t.save}
      </Button>
      <span role="status" className={wrong ? 'text-bad font-semibold' : ''}>
        {wrong ? t.wrong : state === 'saved' && <Saved onGone={() => page.settle()} />}
      </span>
      {state === 'failed' && (
        <span role="alert" className="text-bad font-semibold">
          {[t.failed, message].filter(Boolean).join(': ')}
        </span>
      )}
    </div>
  );
}

/** Se desvanece solo: ya se vio. */
function Saved({ onGone }: { onGone: () => void }) {
  const [fading, setFading] = useState(false);
  const gone = useRef(onGone);
  useEffect(() => {
    gone.current = onGone;
  });
  useEffect(() => {
    const fade = setTimeout(() => setFading(true), SEEN - 600);
    const end = setTimeout(() => gone.current(), SEEN);
    return () => {
      clearTimeout(fade);
      clearTimeout(end);
    };
  }, []);
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-semibold motion-safe:transition-opacity motion-safe:duration-500 ${fading ? 'opacity-0' : ''}`}
    >
      <Check aria-hidden="true" className="text-ok size-5 shrink-0" strokeWidth={3} />
      {t.saved}
    </span>
  );
}

/** Lo que cuida que nada se pierda: lo que quedó de la vez anterior, el aviso al salir y volver a ingresar. */
export function SaveGuard({
  page,
  onRecover,
}: {
  page: SavePage;
  /** Muestra otra vez lo recuperado, por partes. */
  onRecover: (parts: Record<string, Record<string, unknown>>) => void;
}) {
  const { found, leaving, signing } = page;
  const leave = async () => {
    const go = leaving;
    page.ask(null);
    if (await page.save()) go?.();
  };
  return (
    <>
      {found && (
        <div
          role="status"
          className="bg-warn-soft flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl p-4"
        >
          <p className="min-w-0 flex-1 basis-56">
            <strong>{t.found.ask}</strong> {t.found.at(when(found.at))}
          </p>
          <span className="flex flex-wrap gap-3">
            <Button onClick={() => onRecover(page.recover())}>{t.found.recover}</Button>
            <Button look="plain" onClick={() => page.dropFound()}>
              {t.found.discard}
            </Button>
          </span>
        </div>
      )}
      {leaving && (
        <Dialog title={t.leave.title} onClose={() => page.ask(null)}>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => void leave()}>{t.leave.save}</Button>
            <Button
              look="plain"
              onClick={() => {
                page.discard();
                page.ask(null);
                leaving();
              }}
            >
              {t.leave.discard}
            </Button>
            <Button look="plain" onClick={() => page.ask(null)}>
              {t.leave.cancel}
            </Button>
          </div>
        </Dialog>
      )}
      {signing && <SignAgain onDone={() => signing(true)} onClose={() => signing(false)} />}
    </>
  );
}
