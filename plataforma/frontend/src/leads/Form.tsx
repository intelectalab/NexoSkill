import { Cancel } from '../ui/Cancel';
import type { ReactNode } from 'react';

import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/Notice';
import type { useSubmit } from '../ui/useSubmit';
import { texts as t } from './texts';

/** Un formulario corto en su ventana. */
export function Form({
  title,
  action = t.save,
  form,
  wide = false,
  onClose,
  children,
}: {
  title: string;
  action?: string;
  form: ReturnType<typeof useSubmit>;
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog title={title} onClose={onClose} wide={wide}>
      <form
        onSubmit={(e) => {
          // Se abre dentro de la ficha, que tiene sus propios formularios
          e.stopPropagation();
          form.onSubmit(e);
        }}
        className="grid grid-cols-[minmax(0,1fr)] gap-5"
        noValidate
      >
        {form.message && <Notice>{form.message}</Notice>}
        {children}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {action}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
