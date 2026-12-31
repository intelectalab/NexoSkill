import { Sparkles } from 'lucide-react';
import { useContext, useState } from 'react';

import { TemplateContext } from '../../template';
import { Button } from '../../ui/Button';
import { useLoad } from '../../ui/useLoad';
import { texts as tutor } from '../tutor/texts';
import { studentChat } from './api';
import { texts } from './texts';
import { Thread } from './Thread';

const t = texts.student;

/** El chat de quien estudia, dentro de su curso. Si la institución no lo encendió, o no es para su edad, no aparece. */
export function StudentChat({ course }: { course: string }) {
  const { ai = false, guest = false } = useContext(TemplateContext);
  return ai && !guest ? <Offered course={course} /> : null;
}

function Offered({ course }: { course: string }) {
  const [state, , setState] = useLoad((signal) => studentChat.open(course, signal), course);
  const [open, setOpen] = useState(false);
  if (!state?.open) return null;
  return (
    <>
      <Button look="plain" onClick={() => setOpen(true)}>
        <Sparkles aria-hidden="true" className="-ml-1 inline size-5" /> {t.open}
      </Button>
      {open && (
        <Thread
          course={course}
          api={studentChat}
          first={state.turns}
          title={t.title}
          about={`${t.about} ${tutor.warning}`}
          placeholder={t.placeholder}
          told={t.told}
          closed={state.exam ? tutor.exam : state.left === 0 ? t.none(state.limit) : null}
          note={<span className="text-muted text-[0.9375rem]">{t.left(state.left)}</span>}
          onState={setState}
          onClose={() => {
            setOpen(false);
            // Al volver a abrirlo está lo último, y cuántas quedan
            void studentChat.open(course).then(setState, () => undefined);
          }}
        />
      )}
    </>
  );
}
