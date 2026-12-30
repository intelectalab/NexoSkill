import { CreditCard, FlaskConical, KeyRound, Link2, type LucideIcon, Sparkles } from 'lucide-react';

import { PageNote, PageTitle } from '../ui/PageTitle';
import { ownKey } from '../ai/api';
import { request } from '../http';
import { moodle } from '../moodle/api';
import { Tag } from '../participation/common';
import { useMay } from '../permissions';
import { sales } from '../sales/api';
import { useFeature } from '../template';
import { tools } from '../tools/api';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { texts as t } from './templateTexts';

const i = t.integrations;

/** Con qué está conectada la institución, en un solo lugar. Cada conexión se cambia en su pantalla. */
export function IntegrationsPage() {
  const sells = useFeature('sales');
  const charges = useMay('sales.manage') && sells;
  const [links, linksError] = useLoad(moodle.all, 'moodle');
  const [outside, outsideError] = useLoad(tools.all, 'tools');
  const [pays, paysError] = useLoad(
    (signal) => (charges ? sales.online(signal) : Promise.resolve({ data: null })),
    `culqi:${String(charges)}`,
  );
  const [details, detailsError] = useLoad(
    (signal) =>
      request<{
        data: { google_login: boolean; microsoft_login?: boolean };
        google_ready: boolean;
        microsoft_ready?: boolean;
      }>('GET', '/institution/details', { signal }),
    'google',
  );
  const [ai, aiError] = useLoad(ownKey.show, 'ai');
  const open = links?.filter((m) => m.open).length ?? 0;
  const used = outside?.tools.length ?? 0;
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className="grid gap-1">
        <PageTitle>{i.title}</PageTitle>
        <PageNote>{i.about}</PageNote>
      </header>
      <ul className="grid gap-4 sm:grid-cols-2">
        {charges && (
          <One
            icon={CreditCard}
            of={i.list.pay}
            to="/ventas/precios"
            error={paysError}
            state={pays && (pays.data ? (pays.data.live ? i.on : i.trial) : i.off)}
          />
        )}
        <One
          icon={Link2}
          of={i.list.moodle}
          to="/moodle"
          error={linksError}
          state={links && (open > 0 ? i.connected(open) : i.off)}
        />
        <One
          icon={FlaskConical}
          of={i.list.tools}
          to="/herramientas"
          error={outsideError}
          state={outside && (used > 0 ? i.connected(used) : i.off)}
        />
        <One
          icon={Sparkles}
          of={i.list.ai}
          to="/integraciones/ia"
          error={aiError}
          state={ai && (ai.data ? i.on : i.off)}
        />
        {details?.google_ready !== false && (
          <One
            icon={KeyRound}
            of={i.list.google}
            to="/institucion"
            error={detailsError}
            state={details && (details.data.google_login ? i.on : i.off)}
          />
        )}
        {details?.microsoft_ready && (
          <One
            icon={KeyRound}
            of={i.list.microsoft}
            to="/institucion"
            error={null}
            state={details.data.microsoft_login ? i.on : i.off}
          />
        )}
      </ul>
    </section>
  );
}

function One({
  icon: Icon,
  of: [name, about],
  to,
  state,
  error,
}: {
  icon: LucideIcon;
  of: [string, string];
  to: string;
  /** Null: todavía no se sabe. */
  state: string | null;
  error: string | null;
}) {
  const off = state === i.off;
  return (
    <li className="border-box-line bg-box grid content-start gap-3 rounded-2xl border p-5">
      <h2 className="flex items-center gap-3 text-xl font-bold">
        <Icon aria-hidden="true" className="text-muted size-6 shrink-0" /> {name}
      </h2>
      <p className="text-muted">{about}</p>
      <Loaded value={state} error={error}>
        {(said) => (
          <p className="flex flex-wrap items-center justify-between gap-3">
            <Tag warn={said === i.trial}>{said}</Tag>
            <Link
              to={to}
              aria-label={`${off ? i.connect : i.manage}: ${name}`}
              className="text-brand-ink inline-flex min-h-11 items-center font-semibold underline"
            >
              {off ? i.connect : i.manage}
            </Link>
          </p>
        )}
      </Loaded>
    </li>
  );
}
