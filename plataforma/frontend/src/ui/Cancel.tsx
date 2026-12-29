import { type ReactNode, useContext, useState } from 'react';

import { Button } from './Button';
import { Confirm } from './Confirm';
import { dialogTexts as t } from './dialogTexts';
import { LeaveContext } from './leave';

/** Descarta y vuelve. En una ventana, igual que su botón de cerrar; en una página, `dirty` dice si hay algo escrito. */
export function Cancel({
  onClose,
  dirty = false,
  children = t.cancel,
}: {
  onClose: () => void;
  dirty?: boolean;
  children?: ReactNode;
}) {
  const leave = useContext(LeaveContext);
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button look="plain" onClick={leave ?? (dirty ? () => setAsking(true) : onClose)}>
        {children}
      </Button>
      {asking && (
        <Confirm
          title={t.ask}
          detail={t.detail}
          action={t.discard}
          onConfirm={() => {
            onClose();
            return Promise.resolve();
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
}
