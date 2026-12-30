import { Award } from 'lucide-react';

import { Tag } from '../participation/common';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { certificates } from './api';
import { MissingList } from './MyCertificates';
import { texts } from './texts';

const t = texts.mine;

/** El certificado de un curso, dentro del curso: ya lo tiene, o qué le falta para recibirlo. */
export function MyCertificate({
  courseId,
  setting = null,
}: {
  courseId: string;
  /** Cuál de los que da el curso. Null: el que haya. */
  setting?: string | null;
}) {
  const [mine, error] = useLoad((signal) => certificates.mine(signal), courseId);
  return (
    <Loaded value={mine} error={error}>
      {({ issued, pending }) => {
        // El vigente primero: uno anulado pudo darse de nuevo
        const own = issued.filter(
          (c) => c.course_id === courseId && (setting === null || c.setting === setting),
        );
        const given = own.find((c) => c.state === 'VALID') ?? own[0];
        const waiting = pending.find(
          (p) => p.course_id === courseId && (setting === null || p.setting === setting),
        );
        if (given)
          return (
            <div className="border-line bg-surface grid max-w-xl justify-items-start gap-3 rounded-2xl border p-5 sm:p-8">
              <Award aria-hidden="true" className="text-brand-ink size-9" />
              <h2 className="text-xl font-bold break-words">{given.title}</h2>
              {given.heading && <p>{given.heading}</p>}
              {given.state !== 'VALID' && <Tag warn>{texts.states[given.state]}</Tag>}
              <p className="text-muted">
                {t.given(given.issued_at)}
                {given.grade !== null && ` · ${given.grade}`}
              </p>
              {given.reason && <p className="break-words">{t.reason(given.reason)}</p>}
              <Link
                to={`/certificado/${given.code}`}
                className="bg-brand text-on-brand rounded-button inline-flex min-h-12 items-center px-6 font-semibold no-underline"
              >
                {t.see}
              </Link>
            </div>
          );
        if (!waiting)
          return <p className="text-muted text-lg">{setting === null ? t.notGiven : t.notYours}</p>;
        return (
          <div className="border-line bg-surface grid max-w-xl gap-3 rounded-2xl border p-5 sm:p-8">
            <h2 className="text-xl font-bold">{t.pending}</h2>
            {waiting.missing.length === 0 ? (
              <p className="text-ok font-semibold">{t.ready}</p>
            ) : (
              <MissingList missing={waiting.missing} />
            )}
          </div>
        );
      }}
    </Loaded>
  );
}
