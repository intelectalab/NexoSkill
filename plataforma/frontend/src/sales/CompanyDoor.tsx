import { Empty } from '../ui/Empty';
import { useEffect, useState } from 'react';

import { day } from '../dates';
import { type ApiError, asApiError, request } from '../http';
import { Bar } from '../ui/Bar';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { csv, download } from '../ui/csv';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';

interface Seen {
  company: string;
  institution: string;
  until: string;
  deals: {
    id: string;
    title: string;
    courses: string[];
    /** Los que todavía no fueron informados: solo se cuentan. */
    hidden: number;
    workers: { id: string; name: string; percent: number | null; last_seen: string | null }[];
  }[];
}

const t = {
  opening: 'Abriendo…',
  closed: 'Este enlace ya no sirve',
  againDetail:
    'Si venció, pide otro: llega al correo que la empresa tiene registrado en la institución.',
  again: 'Pedir otro enlace',
  asked: 'Listo. Si el enlace había vencido, en unos minutos llega otro a ese correo.',
  title: (company: string) => `Cómo va el personal de ${company}`,
  until: (when: string) =>
    `Este enlace sirve hasta el ${when}. No lo compartas: quien lo tiene ve esta página.`,
  what: 'Ves el avance de cada persona. Sus notas y sus respuestas no se muestran.',
  none: 'Por ahora no hay cursos contratados.',
  nobody: 'Todavía no hay nadie que mostrar.',
  finished: (n: number, of: number) => `Terminaron ${String(n)} de ${String(of)}`,
  hidden: (n: number) =>
    n === 1
      ? 'Falta mostrar a 1 persona: primero hay que informarle que verás su avance. Avísale a la institución cuando lo hagas.'
      : `Falta mostrar a ${String(n)} personas: primero hay que informarles que verás su avance. Avísale a la institución cuando lo hagas.`,
  out: 'Ya no está en el curso',
  never: 'Todavía no entró',
  seen: (when: string) => `Entró por última vez el ${when}`,
  download: 'Descargar para Excel',
  file: 'avance-del-personal.csv',
  head: ['Curso', 'Persona', 'Avance (%)', 'Última visita'],
};

/** Lo que ve quien coordina en la empresa, con el enlace de su correo y sin cuenta. */
export function CompanyDoorPage({ link }: { link: string }) {
  const [page, setPage] = useState<Seen | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [asked, setAsked] = useState(false);
  const again = useSubmit(async () => {
    await request<undefined>('POST', '/company-door/again', { body: { link } });
    setAsked(true);
  });
  useEffect(() => {
    let current = true;
    request<{ data: Seen }>('POST', '/company-door/look', { body: { link } }).then(
      ({ data }) => current && setPage(data),
      (e: unknown) => current && setError(asApiError(e)),
    );
    return () => {
      current = false;
    };
  }, [link]);

  if (page === null)
    return (
      <Card title={error ? t.closed : t.opening}>
        {error && (
          <>
            {again.message && <Notice>{again.message}</Notice>}
            <p role="status">{asked ? t.asked : t.againDetail}</p>
            {!asked && (
              <Button className="justify-self-start" disabled={again.busy} onClick={again.run}>
                {t.again}
              </Button>
            )}
          </>
        )}
      </Card>
    );
  const rows = page.deals.flatMap((d) =>
    d.workers.map((w) => [
      d.title,
      w.name,
      w.percent === null ? t.out : String(w.percent),
      w.last_seen ? day(w.last_seen) : t.never,
    ]),
  );
  return (
    <main className="min-h-dvh pb-16">
      <header className="bg-hero text-hero-ink">
        <div className="mx-auto grid max-w-4xl gap-3 px-4 py-10">
          <p className="break-words">{page.institution}</p>
          <h1 className="text-3xl leading-tight font-bold text-balance break-words sm:text-4xl">
            {t.title(page.company)}
          </h1>
        </div>
      </header>
      <div className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-8 px-4 pt-8">
        <div className="grid gap-3">
          <p className="text-lg">{t.what}</p>
          <p className="text-muted">{t.until(day(page.until))}</p>
          {rows.length > 0 && (
            <Button
              look="plain"
              className="justify-self-start"
              onClick={() => download(t.file, csv([t.head, ...rows]))}
            >
              {t.download}
            </Button>
          )}
        </div>
        {page.deals.length === 0 && <Empty>{t.none}</Empty>}
        {page.deals.map((deal) => (
          <section
            key={deal.id}
            aria-label={deal.title}
            className="border-line grid gap-3 border-t pt-6"
          >
            <h2 className="text-2xl font-bold break-words">{deal.title}</h2>
            {deal.courses.length > 1 && (
              <p className="text-muted break-words">{deal.courses.join(', ')}</p>
            )}
            <p className="font-semibold">
              {deal.workers.length === 0
                ? t.nobody
                : t.finished(
                    deal.workers.filter((w) => w.percent === 100).length,
                    deal.workers.length,
                  )}
            </p>
            {deal.hidden > 0 && <p className="bg-soft rounded-xl p-4">{t.hidden(deal.hidden)}</p>}
            <ul className="divide-line divide-y">
              {deal.workers.map((w) => (
                <li key={w.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3">
                  <span className="grid min-w-0 flex-1 basis-56">
                    <span className="font-semibold break-words">{w.name}</span>
                    <span className="text-muted">
                      {w.last_seen ? t.seen(day(w.last_seen)) : t.never}
                    </span>
                  </span>
                  {w.percent === null ? (
                    <span className="text-muted">{t.out}</span>
                  ) : (
                    <span className="flex w-40 items-center gap-3">
                      <span className="flex-1">
                        <Bar label={w.name} value={w.percent} max={100} />
                      </span>
                      <span className="font-semibold tabular-nums">{w.percent} %</span>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
