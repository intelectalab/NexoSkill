import { Empty } from '../ui/Empty';
import { Award } from 'lucide-react';

import { PageTitle } from '../ui/PageTitle';
import { Tag } from '../participation/common';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { certificates, type Missing } from './api';
import { texts } from './texts';
import { useSay } from '../template';

const t = texts.mine;

export function MissingList({ missing }: { missing: Missing[] }) {
  const say = useSay();
  return (
    <ul className="text-muted grid gap-1">
      {missing.map((m) => (
        <li key={m.kind}>{say(texts.missing(m))}</li>
      ))}
    </ul>
  );
}

export function MyCertificates({ teaches = false }: { teaches?: boolean }) {
  const [mine, error] = useLoad((signal) => certificates.mine(signal), 'mine');
  return (
    <section className="grid gap-6">
      <PageTitle>{t.title}</PageTitle>
      <Loaded value={mine} error={error}>
        {({ issued, pending }) => (
          <>
            {issued.length === 0 && <Empty>{teaches ? t.emptyStaff : t.empty}</Empty>}
            {issued.length > 0 && (
              <ul className="grid gap-4 sm:grid-cols-2">
                {issued.map((c) => (
                  <li
                    key={c.code}
                    className="border-line bg-surface grid content-start gap-3 rounded-2xl border p-5"
                  >
                    <Award
                      aria-hidden="true"
                      className={`size-8 ${c.state === 'VALID' ? 'text-brand-ink' : 'text-muted'}`}
                    />
                    <h2 className="text-xl font-bold break-words">{c.title}</h2>
                    {c.heading && <p>{c.heading}</p>}
                    {c.state !== 'VALID' && (
                      <p>
                        <Tag warn>{texts.states[c.state]}</Tag>
                      </p>
                    )}
                    <p className="text-muted">
                      {t.given(c.issued_at)}
                      {c.grade !== null && ` · ${c.grade}`}
                    </p>
                    {c.reason && <p className="break-words">{t.reason(c.reason)}</p>}
                    <Link
                      to={`/certificado/${c.code}`}
                      className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold"
                    >
                      {t.see}
                      <span className="sr-only">: {c.title}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {pending.length > 0 && (
              <section className="grid gap-3">
                <h2 className="text-2xl font-bold">{t.pending}</h2>
                <ul className="sheet divide-line divide-y">
                  {pending.map((p) => (
                    <li key={`${p.course_id}${p.setting ?? ''}`} className="grid gap-1 px-2 py-4">
                      <Link
                        to={`/cursos/${p.course_id}`}
                        className="text-lg font-semibold break-words"
                      >
                        {p.title}
                        {p.name && `: ${p.name}`}
                      </Link>
                      {p.missing.length === 0 ? (
                        <p className="text-ok font-semibold">{t.ready}</p>
                      ) : (
                        <MissingList missing={p.missing} />
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </Loaded>
    </section>
  );
}
