import { Status } from '../ui/Status';
import { PageTitle } from '../ui/PageTitle';
import { useEffect, useState } from 'react';

import { asApiError } from '../http';
import { isByPath } from '../router';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { api, type Institution, type InstitutionList, shortUrl } from './api';
import { InstitutionForm } from './InstitutionForm';
import { InviteForm } from './InviteForm';
import { PhoneForm } from './PhoneForm';
import { StatusForm } from './StatusForm';
import { stylesTexts } from './stylesApi';
import { texts } from './texts';

const t = texts.list;

type Open =
  | { kind: 'form'; institution: Institution | null }
  | { kind: 'status' | 'invite' | 'phone'; institution: Institution };

export function Institutions({
  edits,
  sells = false,
  onLeave,
}: {
  edits: boolean;
  /** También atiende Ventas: puede volver a su historia. */
  sells?: boolean;
  onLeave: () => void;
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<InstitutionList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const load = () => {
      api.institutions(query, page, controller.signal).then(
        (next) => {
          setResult(next);
          setError(null);
        },
        (e: unknown) => {
          if (controller.signal.aborted) return;
          const failure = asApiError(e);
          if (failure.status === 401) onLeave();
          else setError(failure.message);
        },
      );
    };
    // Espera a que la persona deje de escribir antes de buscar.
    const timer = setTimeout(load, query === '' ? 0 : 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, page, version, onLeave]);

  const saved = () => {
    setOpen(null);
    setVersion((n) => n + 1);
  };
  const close = () => setOpen(null);

  return (
    <main className="mx-auto grid max-w-4xl gap-6 px-4 py-8">
      <PageTitle>{t.title}</PageTitle>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <Field
            label={t.search}
            type="search"
            value={query}
            maxLength={100}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>
        {edits && (
          <Button onClick={() => setOpen({ kind: 'form', institution: null })}>{t.create}</Button>
        )}
      </div>

      {error !== null && (
        <div className="grid justify-items-start gap-3">
          <Notice>{error}</Notice>
          <Button look="plain" onClick={() => setVersion((n) => n + 1)}>
            {texts.retry}
          </Button>
        </div>
      )}
      <p role="status" className={notice ? 'text-ok font-semibold' : 'sr-only'}>
        {notice}
      </p>
      <p role="status" className="text-muted">
        {result === null
          ? error === null && texts.loading
          : result.data.length > 0
            ? t.total(result.meta.total)
            : query === ''
              ? t.empty
              : t.noResults}
      </p>

      {result !== null && result.data.length > 0 && (
        <ul className="sheet divide-line divide-y">
          {result.data.map((institution) => {
            const active = institution.status === 'ACTIVE';
            return (
              <li
                key={institution.id}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-2 py-4"
              >
                <div className="flex min-w-0 flex-1 basis-64 items-center gap-4">
                  <span
                    aria-hidden="true"
                    className="border-line size-9 shrink-0 rounded-full border"
                    style={{ backgroundColor: institution.brand_color }}
                  />
                  <div className="min-w-0">
                    <h2 className="text-lg font-semibold break-words">{institution.name}</h2>
                    <a
                      href={institution.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-muted break-all underline"
                    >
                      {shortUrl(institution.url)}
                    </a>
                    <Link
                      to={`/uso/${institution.id}`}
                      aria-label={`${t.plan}: ${institution.name}`}
                      className="text-brand-ink flex min-h-11 items-center font-semibold underline"
                    >
                      {t.plan}
                    </Link>
                    {sells && institution.lead_id && (
                      <Link
                        to={`/prospectos/${institution.lead_id}`}
                        aria-label={`${t.story}: ${institution.name}`}
                        className="text-brand-ink flex min-h-11 items-center font-semibold underline"
                      >
                        {t.story}
                      </Link>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Status tone={active ? 'ok' : 'bad'}>{active ? t.active : t.suspended}</Status>
                  {edits && (
                    <>
                      <Button
                        look="plain"
                        aria-label={`${t.edit} ${institution.name}`}
                        onClick={() => setOpen({ kind: 'form', institution })}
                      >
                        {t.edit}
                      </Button>
                      <Link
                        to={`/instituciones/${institution.id}`}
                        aria-label={`${stylesTexts.open} ${institution.name}`}
                        className="rounded-button border-line hover:bg-soft inline-flex min-h-11 items-center border-2 px-5 font-semibold no-underline"
                      >
                        {stylesTexts.open}
                      </Link>
                      <Button
                        look="plain"
                        aria-label={`${t.invite} en ${institution.name}`}
                        onClick={() => setOpen({ kind: 'invite', institution })}
                      >
                        {t.invite}
                      </Button>
                      <Button
                        look="plain"
                        aria-label={`${t.phone} en ${institution.name}`}
                        onClick={() => setOpen({ kind: 'phone', institution })}
                      >
                        {t.phone}
                      </Button>
                      <Button
                        look="plain"
                        aria-label={`${active ? t.suspend : t.reactivate} ${institution.name}`}
                        onClick={() => setOpen({ kind: 'status', institution })}
                      >
                        {active ? t.suspend : t.reactivate}
                      </Button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {result !== null && result.meta.pages > 1 && (
        <nav aria-label={t.pages} className="flex flex-wrap items-center gap-3">
          <Button look="plain" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {t.previous}
          </Button>
          <span>{t.page(page, result.meta.pages)}</span>
          <Button
            look="plain"
            disabled={page >= result.meta.pages}
            onClick={() => setPage(page + 1)}
          >
            {t.next}
          </Button>
        </nav>
      )}

      {open?.kind === 'form' && (
        <InstitutionForm
          institution={open.institution}
          domain={location.hostname.replace(/^admin\./, '')}
          byPath={isByPath()}
          onSaved={saved}
          onClose={close}
        />
      )}
      {open?.kind === 'invite' && (
        <InviteForm
          institution={open.institution}
          onSaved={(email) => {
            setNotice(texts.invite.sent(email));
            close();
          }}
          onClose={close}
        />
      )}
      {open?.kind === 'phone' && (
        <PhoneForm
          institution={open.institution}
          onSaved={(email) => {
            setNotice(texts.phone.sent(email));
            close();
          }}
          onClose={close}
        />
      )}
      {open?.kind === 'status' && (
        <StatusForm institution={open.institution} onSaved={saved} onClose={close} />
      )}
    </main>
  );
}
