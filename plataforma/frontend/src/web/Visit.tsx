import { useEffect, useState } from 'react';

import type { Institution } from '../institution/api';
import { useHead } from '../landing/head';
import { askInstitution } from '../leads/api';
import { AskedInterest, AskForm } from '../leads/AskForm';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { plain } from '../ui/plain';
import { RichText } from '../ui/RichText';
import { TextFiles } from '../ui/text/place';
import { useLoad } from '../ui/useLoad';
import { rememberUtm } from '../utm';
import { type Page, type Stock, web } from './api';
import type { Wanted } from './Courses';
import { PublicPage } from './PublicPage';
import { texts } from './texts';

const t = texts.page;

/** La página pública, para quien llega sin ingresar. */
export function Visit({
  institution,
  onEnter,
  onBuy,
}: {
  institution: Institution;
  onEnter: () => void;
  onBuy?: ((course: string) => void) | undefined;
}) {
  const [shown, error] = useLoad(web.visit, 'web');
  useEffect(() => rememberUtm(), []);
  if (shown === null)
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <Loaded value={null} error={error}>
          {() => null}
        </Loaded>
      </main>
    );
  return <Shown {...{ institution, onEnter, onBuy, shown }} />;
}

function Shown({
  institution,
  onEnter,
  onBuy,
  shown: { page, ...stock },
}: {
  institution: Institution;
  onEnter: () => void;
  onBuy: ((course: string) => void) | undefined;
  shown: Stock & { page: Page };
}) {
  const [asking, setAsking] = useState<{ wanted: Wanted | null } | null>(null);
  const [reading, setReading] = useState<'terms' | 'privacy' | null>(null);
  const hero = page.sections.find((s) => s.kind === 'HERO');
  useHead(
    page.seo_title ?? institution.name,
    page.seo_text ?? plain(hero?.text ?? '').slice(0, 160),
  );
  const wanted = asking?.wanted ?? null;
  return (
    <TextFiles value="/api/v1/web/files/">
      <AskedInterest value={stock.asks ?? null}>
        <PublicPage
          owner={institution}
          page={page}
          stock={stock}
          onEnter={onEnter}
          onBuy={onBuy}
          onAsk={(next) => setAsking({ wanted: next })}
          onLegal={setReading}
          send={(lead) => askInstitution(lead, null)}
          country={institution.country ?? 'PE'}
        />
        {asking && (
          <Dialog title={wanted ? t.askAbout(wanted.title) : t.ask} onClose={() => setAsking(null)}>
            <AskForm
              country={institution.country ?? 'PE'}
              send={(lead) => askInstitution(lead, wanted)}
            />
          </Dialog>
        )}
        {reading && (
          <Dialog title={texts.whole[reading]} size="full" onClose={() => setReading(null)}>
            <RichText text={page[reading] ?? ''} />
          </Dialog>
        )}
      </AskedInterest>
    </TextFiles>
  );
}
