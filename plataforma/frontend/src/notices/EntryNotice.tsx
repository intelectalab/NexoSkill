import { useState } from 'react';

import { when } from '../dates';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { RichText } from '../ui/RichText';
import { readBlocks } from '../ui/text/read';
import { useLoad } from '../ui/useLoad';
import { notices } from './api';
import { Goes } from './Goes';
import { texts } from './texts';

/**
 * Los anuncios que se ponen delante al entrar, de uno en uno. Cerrado, no vuelve a salir en ningún equipo.
 * Si no se pudieron traer no se dice nada: están también en «Anuncios».
 */
export function EntryNotice() {
  const [list] = useLoad((signal) => notices.entering(signal), 'entering');
  const [seen, setSeen] = useState(0);
  const now = list?.[seen];
  if (!now) return null;
  const close = (confirm: boolean, next = seen + 1) => {
    setSeen(next);
    // Cerrar la ventana no es confirmar: eso se hace con su botón
    if (confirm) void notices.acknowledge(now.id).catch(() => undefined);
    void notices.close(now.id).catch(() => undefined);
  };
  const kinds = readBlocks(now.body).map(({ block }) => block.type);
  const hasImage = kinds.includes('image');
  return (
    <Dialog
      key={now.id}
      title={now.title}
      size={hasImage ? 'wide' : 'normal'}
      onClose={() => close(false)}
    >
      <div className="grid gap-5">
        <p className="text-muted flex flex-wrap justify-between gap-x-4">
          <span>{when(now.at)}</span>
          {list.length > 1 && <span>{texts.entry.of(seen + 1, list.length)}</span>}
        </p>
        {/* Un afiche se ve entero y grande, sin pasar del alto de la pantalla */}
        <div
          className={`min-w-0 [&_img]:max-h-[60dvh] ${kinds.every((k) => k === 'image') ? '[&_figure]:max-w-full' : ''}`}
        >
          <RichText text={now.body} />
        </div>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => close(now.ack)}>
            {now.ack ? texts.list.ack : texts.entry.close}
          </Button>
          {/* A otra pantalla, los que faltan esperan a la próxima vez: no le tapan a dónde fue */}
          <Goes to={now.goes_to} text={now.goes_text} onInside={() => close(false, list.length)} />
        </div>
      </div>
    </Dialog>
  );
}
