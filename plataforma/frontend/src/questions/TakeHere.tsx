import { createPortal } from 'react-dom';

import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { questions } from './api';
import type { Taken } from './import/Saved';
import { TakeQuestions } from './import/TakeQuestions';
import { texts } from './texts';

/**
 * Traer preguntas de un archivo sin salir de donde se van a usar. Como en «Crear pregunta aquí», se dibuja al final
 * de la página: puede abrirse dentro de otro formulario.
 */
export function TakeHere({
  courseId,
  onTaken,
  onClose,
}: {
  /** Null: van al banco general. */
  courseId: string | null;
  /** Al guardar, y otra vez si ahí mismo se deshace. */
  onTaken: (taken: Taken) => void;
  onClose: () => void;
}) {
  const [bank, error, setBank] = useLoad(
    (signal) => questions.bank(courseId, signal),
    courseId ?? '',
  );
  return createPortal(
    <div onSubmit={(e) => e.stopPropagation()}>
      <Dialog title={texts.import.title} size="full" onClose={onClose}>
        {bank === null ? (
          error ? (
            <Notice>{error}</Notice>
          ) : (
            <p role="status">{texts.loading}</p>
          )
        ) : (
          <TakeQuestions
            bank={bank}
            onSaved={() => void questions.bank(courseId).then(setBank, () => undefined)}
            onTaken={(taken) => {
              onTaken(taken);
              // Si algo quedó por corregir, se sigue aquí
              if (!taken.left && taken.undone === null) onClose();
            }}
          />
        )}
      </Dialog>
    </div>,
    document.body,
  );
}
