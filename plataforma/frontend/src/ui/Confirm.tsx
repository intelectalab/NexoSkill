import { Button } from './Button';
import { Dialog } from './Dialog';
import { Notice } from './Notice';
import { useSubmit } from './useSubmit';

/** Antes de quitar algo. El botón dice qué pasa, no «Aceptar». */
export function Confirm({
  title,
  detail,
  action,
  onConfirm,
  onClose,
}: {
  title: string;
  detail: string;
  action: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const form = useSubmit(async () => {
    await onConfirm();
    onClose();
  });
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="grid gap-5">
        <p>{detail}</p>
        {form.message && <Notice>{form.message}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button onClick={form.run} disabled={form.busy}>
            {action}
          </Button>
          <Button look="plain" onClick={onClose}>
            Cancelar
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
