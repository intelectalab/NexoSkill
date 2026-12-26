import { Eye } from 'lucide-react';
import { useEffect, useState } from 'react';

import { api } from '../institution/api';
import { Button } from '../ui/Button';
import { texts } from './texts';

const t = texts.visit;
const CHECK = 15_000;

/** La franja que no se va mientras alguien de NexoSkill mira el aula. Si cortan la visita, sale. */
export function VisitBand({
  until,
  name,
  onLeave,
}: {
  until: string;
  /** La institución. */
  name: string;
  onLeave: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const look = () => {
      setNow(Date.now());
      api.me().then(
        (me) => {
          if (!me) onLeave();
        },
        () => undefined,
      );
    };
    const timer = setInterval(look, CHECK);
    return () => clearInterval(timer);
  }, [onLeave]);
  const left = Math.max(1, Math.ceil((Date.parse(until) - now) / 60_000));
  return (
    <div
      role="region"
      aria-label={t.band}
      className="bg-warn-soft border-warn text-ink sticky top-0 z-30 flex flex-wrap items-center gap-x-4 gap-y-2 border-b-4 px-4 py-2"
    >
      <Eye aria-hidden="true" className="size-6 shrink-0" />
      <p className="min-w-0 flex-1 basis-56">
        <strong>{t.watching(name)}</strong> {t.only(left)}
      </p>
      <Button look="plain" onClick={() => void api.signOut().then(onLeave, onLeave)}>
        {t.leave}
      </Button>
    </div>
  );
}
