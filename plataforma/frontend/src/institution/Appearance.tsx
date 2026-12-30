import { PageTitle } from '../ui/PageTitle';

import { request } from '../http';
import { useLogoColors } from '../theme/fromLogo';
import { PLAIN_LOOK } from '../theme/look';
import type { FullStyle } from '../theme/presets';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import type { Institution } from './api';
import { LogoField } from './LogoField';
import { texts as t } from './lookTexts';
import { MyStyles } from './MyStyles';
import { StyleEditor } from './StyleEditor';
import { texts } from './texts';

const box = 'border-box-line bg-box grid content-start gap-4 rounded-2xl border p-5';

/** Sin marca propia en su plan solo cambia el logo. */
export function Appearance(props: {
  institution: Institution;
  onSaved: (changes: Partial<Institution>) => void;
}) {
  if (props.institution.own_brand !== false) return <Brand {...props} />;
  return (
    <section className="grid gap-6">
      <PageTitle>{t.title}</PageTitle>
      <p className="text-lg">{t.locked}</p>
      <div className={box}>
        <LogoField
          logo={props.institution.logo ?? null}
          onLogo={(logo) => props.onSaved({ logo })}
        />
      </div>
      <p className="flex flex-wrap gap-x-6">
        <Link to="/plantilla" className="text-brand-ink flex min-h-11 items-center font-semibold">
          {t.toEntrance}
        </Link>
        <Link to="/institucion" className="text-brand-ink flex min-h-11 items-center font-semibold">
          {t.toDetails}
        </Link>
      </p>
    </section>
  );
}

/** La marca de la institución, que arma quien la administra. */
function Brand({
  institution,
  onSaved,
}: {
  institution: Institution;
  onSaved: (changes: Partial<Institution>) => void;
}) {
  const logo = institution.logo ?? null;
  const fromLogo = useLogoColors(logo);
  const now: FullStyle = {
    brand_color: institution.brand_color,
    style: institution.style ?? 'COVER',
    look: institution.look ?? PLAIN_LOOK,
  };
  return (
    <StyleEditor
      name={institution.name}
      logo={logo}
      level={institution.level}
      classic={institution.classic_look}
      now={now}
      onSave={async (draft) => {
        const { data } = await request<{ data: Partial<Institution> }>(
          'PUT',
          '/institution/appearance',
          { body: draft },
        );
        onSaved({ ...draft, ...data });
      }}
      header={
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <PageTitle>{t.title}</PageTitle>
            <Link to="/crear-sitio" className="text-brand-ink font-semibold">
              {texts.appearance.wizard}
            </Link>
          </div>
          <p className="text-muted max-w-prose text-lg">{t.detail}</p>
        </>
      }
      ready={(draft, put) => <MyStyles draft={draft} put={put} />}
      bring={({ brand_color, look }, put) => (
        <>
          <LogoField logo={logo} onLogo={(next) => onSaved({ logo: next })} />
          {fromLogo.length > 0 && (
            <Button
              look="plain"
              className="justify-self-start"
              onClick={() =>
                put(
                  {
                    brand_color: fromLogo[0] ?? brand_color,
                    look: { ...look, frame: null, accent: fromLogo[1] ?? null },
                  },
                  t.applied([t.parts.colors]),
                )
              }
            >
              {t.fromLogo}
            </Button>
          )}
        </>
      )}
    />
  );
}
