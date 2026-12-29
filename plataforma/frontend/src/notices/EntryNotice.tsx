import { useState } from 'react';

import { when } from '../dates';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { RichText } from '../ui/RichText';
import { useLoad } from '../ui/useLoad';
import { notices } from './api';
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
  const close = (confirm: boolean) => {
    setSeen(seen + 1);
    // Cerrar la ventana no es confirmar: eso solo lo hace la familia, con su botón
    if (confirm) void notices.acknowledge(now.id).catch(() => undefined);
    void notices.close(now.id).catch(() => undefined);
  };
  return (
    <Dialog key={now.id} title={now.title} onClose={() => close(false)}>
      <div className="grid gap-5">
        <p className="text-muted">{when(now.at)}</p>
        <RichText text={now.body} />
        <Button className="justify-self-start" onClick={() => close(now.ack)}>
          {now.ack ? texts.list.ack : texts.entry.close}
        </Button>
      </div>
    </Dialog>
  );
}
