import { useState } from 'react';
import { createPortal } from 'react-dom';

import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { questions } from './api';
import { KindCards } from './KindCards';
import { kinds } from './kinds';
import { QuestionEditor } from './QuestionEditor';
import type { Picked } from './QuestionPicker';
import { texts } from './texts';

/**
 * Escribir una pregunta sin salir de donde se va a usar. Queda en el banco del curso, como cualquier otra.
 * Se dibuja al final de la página: puede abrirse dentro de otro formulario, y uno no puede ir dentro de otro.
 */
export function NewHere({
  courseId,
  id = null,
  kind: given = null,
  games = true,
  onSaved,
  onOther,
  onClose,
}: {
  /** Null: va al banco general. */
  courseId: string | null;
  /** Cambiar una que ya está en ese banco. */
  id?: string | null;
  /** Ya se eligió de qué tipo. */
  kind?: string | null;
  games?: boolean;
  onSaved: (question: Picked) => void;
  /** Volver a elegir, si el tipo se eligió afuera. */
  onOther?: () => void;
  onClose: () => void;
}) {
  const [bank, error, setBank] = useLoad(
    (signal) => questions.bank(courseId, signal),
    courseId ?? '',
  );
  const [kind, setKind] = useState(given);
  return createPortal(
    // React lleva el envío hasta el formulario de atrás, aunque esta ventana no esté dentro de él
    <div onSubmit={(e) => e.stopPropagation()}>
      <Dialog
        title={
          id !== null
            ? texts.look.edit
            : kind === null
              ? texts.gallery.title
              : texts.gallery.fresh(kinds[kind]?.name ?? '')
        }
        size="full"
        onClose={onClose}
      >
        {kind === null && id === null ? (
          <KindCards heading="h3" games={games} onCreate={setKind} />
        ) : bank === null ? (
          error ? (
            <Notice>{error}</Notice>
          ) : (
            <p role="status">{texts.loading}</p>
          )
        ) : (
          <QuestionEditor
            key={kind}
            bank={bank}
            id={id}
            kind={kind}
            inside
            onBank={setBank}
            onOther={given === null ? () => setKind(null) : (onOther ?? onClose)}
            onDone={(_, saved) => {
              if (saved?.status === 'PUBLISHED')
                onSaved({ id: saved.id, kind: saved.kind, stem: saved.stem });
              else onClose();
            }}
          />
        )}
      </Dialog>
    </div>,
    document.body,
  );
}
