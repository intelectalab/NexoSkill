import { useState } from 'react';

import { Services } from '../status/StatusPage';
import { fileToPlatform } from '../support/api';
import { Book } from '../support/Book';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { RichText } from '../ui/RichText';
import { useSubmit } from '../ui/useSubmit';
import { findCertificate } from './api';
import { CARD } from './Ask';
import { Band, PageHead } from './blocks';
import { pageTexts } from './pageTexts';
import { WIDE } from './parts';
import type { PageProps } from './ProductPages';
import { texts } from './texts';

/** Los términos o la política de privacidad, como los escribió el equipo. */
export function LegalPage({ title, text }: { title: string; text: string }) {
  return (
    <>
      <PageHead label={texts.columns.legal} title={title} description="" />
      <Band>
        <div className="max-w-190 text-lg break-words">
          <RichText text={text} />
        </div>
      </Band>
    </>
  );
}

export function SiteBook({ title, description }: PageProps) {
  return (
    <Book
      send={fileToPlatform}
      className={`${WIDE} grid py-14.5 *:max-w-190`}
      header={<PageHead label={texts.columns.consumer} title={title} description={description} />}
    />
  );
}

export function SiteStatus({ title, description }: PageProps) {
  return (
    <>
      <PageHead label={texts.nav.status} title={title} description={description} />
      <Band>
        <Services />
      </Band>
    </>
  );
}

/** Con el código basta: lleva a la página de la institución que lo dio, donde se ve completo. */
export function CertificateFinder({ title, description }: PageProps) {
  const t = pageTexts.certificate;
  const [code, setCode] = useState('');
  const [wrong, setWrong] = useState(false);
  const form = useSubmit(async () => {
    const plain = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-Z2-9]{12}$/.test(plain)) {
      setWrong(true);
      return;
    }
    location.assign(await findCertificate(plain.match(/.{4}/g)?.join('-') ?? ''));
  });
  return (
    <>
      <PageHead label={texts.course.certificates} title={title} description={description} />
      <Band>
        <form onSubmit={form.onSubmit} noValidate className={`${CARD} grid max-w-140 gap-4`}>
          <Field
            label={t.code}
            placeholder={t.placeholder}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            maxLength={20}
            value={code}
            error={wrong ? t.wrong : (form.message ?? undefined)}
            onChange={(e) => {
              setCode(e.target.value);
              setWrong(false);
            }}
          />
          <Button type="submit" disabled={form.busy} className="justify-self-start">
            {form.busy ? t.checking : t.check}
          </Button>
        </form>
      </Band>
    </>
  );
}
