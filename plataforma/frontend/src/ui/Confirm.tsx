import { Button } from './Button';
import { Dialog } from './Dialog';
import { Notice } from './Notice';
import { useSubmit } from './useSubmit';

/** Antes de quitar algo. El botón dice qué pasa, no «Aceptar». */
export function Confirm({
  title,
  detail,
  action,
  cancel = 'Cancelar',
  onConfirm,
  onClose,
}: {
  title: string;
  detail: string;
  action: string;
  cancel?: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const form = useSubmit(async () => {
    await onConfirm();
    onClose();
  });
  // Un motivo para no quitarlo puede venir con el nombre de un campo que aquí no se ve
  const problem = form.message ?? Object.values(form.fields)[0];
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="grid gap-5">
        <p>{detail}</p>
        {problem && <Notice>{problem}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button onClick={form.run} disabled={form.busy}>
            {action}
          </Button>
          <Button look="plain" onClick={onClose}>
            {cancel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
