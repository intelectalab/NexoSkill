import { useState } from 'react';

import { PageNote, PageTitle } from '../ui/PageTitle';
import { scales } from '../grades/api';
import { SubstituteRule } from '../grades/SubstituteRule';
import { request } from '../http';
import type { KidWay } from '../kids/api';
import { KidWays } from '../kids/KidWays';
import { useMay } from '../permissions';
import { countries, countryNames, setCountry } from '../countries';
import { currencies, type Currency, inMoney, setCurrency } from '../money';
import { hrefOf } from '../router';
import { useFeature, useSay } from '../template';
import type { Level } from '../theme/palette';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import type { Institution } from './api';
import { texts as t, ZONES } from './detailsTexts';
import { FileLimits } from './FileLimits';

const box = 'border-box-line bg-box grid content-start gap-4 rounded-2xl border p-5';

interface Details {
  name: string;
  slug: string;
  level: Level;
  legal_name: string | null;
  tax_id: string | null;
  address: string | null;
  economic_activity?: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  timezone: string;
  country?: string;
  currency?: Currency;
  open_signup: boolean;
  google_login: boolean;
  microsoft_login?: boolean;
  /** El dominio de su Microsoft 365. */
  microsoft_tenant?: string | null;
  idle_minutes: number | null;
}
interface Loading {
  data: Details;
  /** El servidor tiene las llaves de Google. */
  google_ready: boolean;
  microsoft_ready?: boolean;
  kid_doors?: KidWay[];
  /** Con algo vendido, la moneda ya no cambia. */
  has_sold?: boolean;
}

const currencyNames = Object.fromEntries(
  Object.entries(currencies).map(([code, { name, symbol }]) => [
    code,
    `${name.charAt(0).toUpperCase()}${name.slice(1)} (${symbol})`,
  ]),
);

/** Quién es la institución y cómo se entra a ella. */
export function DetailsPage({ onSaved }: { onSaved: (changes: Partial<Institution>) => void }) {
  const [details, error] = useLoad(
    (signal) => request<Loading>('GET', '/institution/details', { signal }),
    'details',
  );
  return (
    <section className="grid gap-6">
      <header className="grid gap-1">
        <PageTitle>{t.title}</PageTitle>
        <PageNote>{t.detail}</PageNote>
      </header>
      <Loaded value={details} error={error}>
        {(loaded) => <Form loaded={loaded} onSaved={onSaved} />}
      </Loaded>
    </section>
  );
}

function Form({
  loaded,
  onSaved,
}: {
  loaded: Loading;
  onSaved: (changes: Partial<Institution>) => void;
}) {
  const [draft, setDraft] = useState(loaded.data);
  const [idle, setIdle] = useState(String(loaded.data.idle_minutes ?? ''));
  const [saved, setSaved] = useState(false);
  const [ways, setWays] = useState(loaded.kid_doors ?? []);
  const say = useSay();
  const sells = useFeature('sales');
  const trains = useFeature('training');
  const maySell = useMay('sales.manage');
  const people = useMay('people.manage');
  const exports = useMay('reports.view') && people;
  const children = draft.level === 'KINDER';
  const peru = (draft.country ?? 'PE') === 'PE';
  const microsoft = draft.microsoft_login === true && loaded.microsoft_ready === true;
  const form = useSubmit(async () => {
    const { data } = await request<Loading>('PUT', '/institution/details', {
      body: { ...draft, idle_minutes: idle.trim() === '' ? null : idle },
    });
    setDraft(data);
    setIdle(String(data.idle_minutes ?? ''));
    setCurrency(data.currency);
    setCountry(data.country);
    onSaved({
      ...(data.currency && { currency: data.currency }),
      ...(data.country && { country: data.country }),
      name: data.name,
      signup: data.open_signup,
      google: data.google_login && loaded.google_ready,
      microsoft: data.microsoft_login === true && loaded.microsoft_ready === true,
      legal: { name: data.legal_name, tax_id: data.tax_id, address: data.address },
    });
    setSaved(true);
  });
  const change = (next: Partial<Details>) => {
    setDraft((now) => ({ ...now, ...next }));
    setSaved(false);
  };
  const text = (
    field:
      | 'name'
      | 'legal_name'
      | 'tax_id'
      | 'address'
      | 'economic_activity'
      | 'contact_email'
      | 'contact_phone',
  ) => ({
    value: draft[field] ?? '',
    error: form.fields[field],
    onChange: (e: { target: { value: string } }) => change({ [field]: e.target.value }),
  });
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2 2xl:grid-cols-3">
      <form onSubmit={form.onSubmit} noValidate className="contents">
        <section className={`${box} 2xl:col-span-2 2xl:grid-cols-2 2xl:gap-x-6`}>
          <h2 className="col-span-full text-2xl font-bold">{t.data}</h2>
          <Field label={t.name} hint={t.nameHint} maxLength={150} {...text('name')} />
          <div>
            <p className="font-semibold">{t.address}</p>
            <p className="break-all">
              {location.host}
              {hrefOf('')}
            </p>
            <p className="text-muted">{t.addressHint}</p>
          </div>
          <p>
            {t.logo}{' '}
            <Link to="/apariencia" className="text-brand-ink font-semibold underline">
              {t.brand}
            </Link>
            .
          </p>
          <Field label={t.legalName} maxLength={150} {...text('legal_name')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={peru ? t.taxId : t.taxIdElse}
              {...(peru && { inputMode: 'numeric' })}
              maxLength={peru ? 11 : 20}
              {...text('tax_id')}
            />
            <Field label={t.phone} type="tel" maxLength={20} {...text('contact_phone')} />
          </div>
          <Field label={t.street} hint={t.legalHint} maxLength={200} {...text('address')} />
          {trains && (
            <Field
              label={t.activity}
              hint={t.activityHint}
              maxLength={150}
              {...text('economic_activity')}
            />
          )}
          <Field label={t.email} type="email" maxLength={254} {...text('contact_email')} />
        </section>

        <div className="grid gap-5">
          <section className={box}>
            <h2 className="text-2xl font-bold">{t.security}</h2>
            <p>{t.second}</p>
            {!children && (
              <Check
                checked={draft.open_signup}
                onChange={(e) => change({ open_signup: e.target.checked })}
              >
                <span className="block font-semibold">{t.signup}</span>
                <span className="text-muted">{say(t.signupHint)}</span>
              </Check>
            )}
            <Check
              checked={draft.google_login && loaded.google_ready}
              disabled={!loaded.google_ready}
              onChange={(e) => change({ google_login: e.target.checked })}
            >
              <span className="block font-semibold">{t.google}</span>
              <span className="text-muted">
                {loaded.google_ready ? t.googleHint : t.googleMissing}
              </span>
            </Check>
            <Check
              checked={microsoft}
              disabled={!loaded.microsoft_ready}
              onChange={(e) => change({ microsoft_login: e.target.checked })}
            >
              <span className="block font-semibold">{t.microsoft}</span>
              <span className="text-muted">
                {loaded.microsoft_ready ? t.microsoftHint : t.googleMissing}
              </span>
            </Check>
            {microsoft && (
              <Field
                label={t.microsoftDomain}
                hint={t.microsoftDomainHint}
                autoCapitalize="none"
                spellCheck={false}
                maxLength={100}
                value={draft.microsoft_tenant ?? ''}
                error={form.fields.microsoft_tenant}
                onChange={(e) => change({ microsoft_tenant: e.target.value })}
              />
            )}
            <Field
              label={t.idle}
              hint={t.idleHint}
              inputMode="numeric"
              maxLength={3}
              value={idle}
              error={form.fields.idle_minutes}
              onChange={(e) => {
                setIdle(e.target.value.replace(/\D/g, ''));
                setSaved(false);
              }}
            />
          </section>

          <section className={box}>
            <h2 className="text-2xl font-bold">{t.region}</h2>
            {draft.country !== undefined && (
              <Select
                label={t.country}
                hint={t.countryHint}
                options={countryNames}
                value={draft.country}
                error={form.fields.country}
                onChange={(e) => {
                  const country = e.target.value;
                  const usual = countries[country]?.[2];
                  // El país trae su moneda, salvo que ya haya ventas en otra
                  change({ country, ...(usual && !loaded.has_sold && { currency: usual }) });
                }}
              />
            )}
            {draft.currency !== undefined && (
              <Select
                label={t.currency}
                hint={loaded.has_sold ? t.currencySold : t.currencyHint}
                options={currencyNames}
                value={draft.currency}
                disabled={loaded.has_sold}
                error={form.fields.currency}
                onChange={(e) => change({ currency: e.target.value as Currency })}
              />
            )}
            <Select
              label={t.zone}
              options={{
                ...(ZONES[draft.timezone] ? {} : { [draft.timezone]: draft.timezone }),
                ...ZONES,
              }}
              value={draft.timezone}
              error={form.fields.timezone}
              onChange={(e) => change({ timezone: e.target.value })}
            />
            <p className="text-muted">{t.zoneHint}</p>
          </section>
        </div>

        <div className="flex flex-wrap items-center gap-4 col-span-full">
          {form.message && <Notice>{form.message}</Notice>}
          <Button type="submit" disabled={form.busy}>
            {t.save}
          </Button>
          <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
            {saved && t.saved}
          </p>
        </div>
      </form>
      <KidWays
        always={children}
        saved={ways}
        onSaved={(next) => {
          setWays(next);
          onSaved({ kid_doors: next });
        }}
      />
      {!children && <Grades />}
      <FileLimits className={box} />
      {exports && (
        <section className={box}>
          <h2 className="text-2xl font-bold">{t.export}</h2>
          <p>{t.exportDetail}</p>
          <a
            href={hrefOf('/api/v1/institution/data')}
            download
            className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold underline"
          >
            {t.exportButton}
          </a>
        </section>
      )}
      {sells && maySell && (
        <section className={box}>
          <h2 className="text-2xl font-bold">{t.payments}</h2>
          <p>
            {inMoney(t.paymentsDetail)}{' '}
            <Link to="/ventas/precios" className="text-brand-ink font-semibold underline">
              {t.sales}
            </Link>
            .
          </p>
        </section>
      )}
    </div>
  );
}

/** La misma regla que en «Escala de notas»: cambiarla aquí la cambia allá. */
function Grades() {
  const [data, error, setData] = useLoad((signal) => scales.get(signal), 'scales');
  return (
    <section className={box}>
      <h2 className="text-2xl font-bold">{t.grades}</h2>
      <Loaded value={data} error={error}>
        {(shown) => <SubstituteRule data={shown} onSaved={setData} />}
      </Loaded>
    </section>
  );
}
