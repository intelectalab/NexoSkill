import { PageActions, PageNote } from '../ui/PageTitle';
import { CourseScope, type ScopeCategory } from './CourseScope';
import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { plainDay } from '../dates';
import { card, Tag } from '../participation/common';
import { useOpening } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { More } from '../ui/More';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import {
  type Bundle,
  type BundleInput,
  type Coupon,
  type CouponInput,
  money,
  type Offers,
  sales,
} from './api';
import { texts as t } from './texts';

/** En cuántas cuotas se puede pagar, como máximo. */
export const partsOptions = Object.fromEntries(
  Array.from({ length: 12 }, (_, i) => [i + 1, t.maxPartsOption(i + 1)]),
);

/** Varios cursos a un solo precio. */
export function Bundles() {
  const say = useSay();
  const [offers, error, setOffers] = useLoad(sales.offers, 'offers');
  const [editing, setEditing] = useState<Bundle | 'new' | null>(null);
  return (
    <div className="grid gap-6">
      <PageNote>{say(t.bundlesHint)}</PageNote>
      <PageActions>
        <Button onClick={() => setEditing('new')}>{t.newBundle}</Button>
      </PageActions>
      <Loaded value={offers} error={error}>
        {({ bundles }) =>
          bundles.length === 0 ? (
            <Empty>{t.noBundles}</Empty>
          ) : (
            <ul className="grid items-start gap-4 xl:grid-cols-2 2xl:grid-cols-3">
              {bundles.map((bundle) => (
                <li key={bundle.id} className={card}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="grid min-w-0 flex-1 basis-56 gap-1">
                      <h2 className="text-xl font-bold break-words">{bundle.title}</h2>
                      <p className="break-words">
                        {t.includes(bundle.courses.map((c) => c.title).join(', '))}
                      </p>
                      {bundle.parts > 1 && (
                        <p className="text-muted">{t.maxPartsOption(bundle.parts)}</p>
                      )}
                    </div>
                    <div className="grid justify-items-start gap-1 sm:justify-items-end">
                      <span className="text-xl font-bold">{money(bundle.price)}</span>
                      {!bundle.ready ? (
                        <Tag warn>{say(t.notReady)}</Tag>
                      ) : (
                        !bundle.listed && <Tag>{t.notListed}</Tag>
                      )}
                    </div>
                  </div>
                  <Button
                    look="plain"
                    className="justify-self-start"
                    aria-label={`${t.edit}: ${bundle.title}`}
                    onClick={() => setEditing(bundle)}
                  >
                    {t.edit}
                  </Button>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {editing && offers && (
        <BundleForm
          bundle={editing === 'new' ? null : editing}
          courses={offers.data}
          categories={offers.categories ?? []}
          onSaved={(next) => {
            setOffers(next);
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function BundleForm({
  bundle,
  courses,
  categories,
  onSaved,
  onClose,
}: {
  bundle: Bundle | null;
  courses: Offers['data'];
  categories: ScopeCategory[];
  onSaved: (next: Offers) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [draft, setDraft] = useState<BundleInput>({
    title: bundle?.title ?? '',
    summary: bundle?.summary ?? '',
    price: bundle?.price ?? '',
    parts: bundle?.parts ?? 1,
    listed: bundle?.listed ?? true,
    courses: bundle?.loose ?? [],
    categories: bundle?.categories ?? [],
  });
  const form = useSubmit(async () => onSaved(await sales.bundle(bundle?.id ?? null, draft)));
  const change = (next: Partial<BundleInput>) => setDraft((now) => ({ ...now, ...next }));
  return (
    <Dialog title={bundle ? t.editBundle : t.newBundle} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.bundleTitle}
          value={draft.title}
          maxLength={120}
          error={form.fields.title}
          onChange={(e) => change({ title: e.target.value })}
        />
        <TextArea
          label={t.bundleSummary}
          rows={2}
          maxLength={500}
          value={draft.summary}
          error={form.fields.summary}
          onChange={(e) => change({ summary: e.target.value })}
        />
        <CourseScope
          grows
          legend={say(t.bundleCourses)}
          courses={courses}
          categories={categories}
          value={draft}
          error={form.fields.courses ?? form.fields.categories}
          onChange={change}
        />
        <Field
          label={t.bundlePrice}
          inputMode="decimal"
          value={draft.price}
          maxLength={8}
          error={form.fields.price}
          onChange={(e) => change({ price: e.target.value })}
        />
        <Select
          label={t.maxParts}
          options={partsOptions}
          value={draft.parts}
          error={form.fields.parts}
          onChange={(e) => change({ parts: Number(e.target.value) })}
        />
        <Check checked={draft.listed} onChange={(e) => change({ listed: e.target.checked })}>
          {t.offered}
        </Check>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.save}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}

/** Los códigos de descuento y cuánto se usó cada uno. */
export function Coupons() {
  const say = useSay();
  const [list, error, setList] = useLoad(sales.coupons, 'coupons');
  const [offers] = useLoad(sales.offers, 'offers');
  const [editing, setEditing] = useState<Coupon | 'new' | null>(null);
  useOpening(true, () => setEditing('new'));
  const titleOf = (ids: string[] | null) => {
    if (ids === null) return say(t.everything);
    const names = ids.map((id) => offers?.data.find((c) => c.id === id)?.title ?? '');
    return names.length > 3 ? say(t.manyCourses(names.length)) : names.join(', ');
  };
  const problemOf = (coupon: Coupon) =>
    !coupon.active
      ? t.couponOff
      : coupon.expired
        ? t.couponExpired
        : coupon.used >= coupon.max_uses
          ? t.usedUp
          : null;
  return (
    <div className="grid gap-6">
      <PageNote>{t.couponsHint}</PageNote>
      <PageActions>
        <Button onClick={() => setEditing('new')}>{t.newCoupon}</Button>
      </PageActions>
      <Loaded value={list} error={error}>
        {(coupons) =>
          coupons.length === 0 ? (
            <Empty>{t.noCoupons}</Empty>
          ) : (
            <ul className="grid items-start gap-4 xl:grid-cols-2 2xl:grid-cols-3">
              {coupons.map((coupon) => (
                <li key={coupon.id} className={card}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="grid min-w-0 flex-1 basis-56 gap-1">
                      <h2 className="text-xl font-bold break-all">{coupon.code}</h2>
                      <p className="break-words">
                        {t.percentOff(coupon.percent)} · {titleOf(coupon.courses)}
                      </p>
                      <p className="text-muted">
                        {t.dates(plainDay(coupon.starts_on), plainDay(coupon.ends_on))}
                      </p>
                      <p>{t.uses(coupon.used, coupon.max_uses)}</p>
                    </div>
                    {problemOf(coupon) && <Tag warn>{problemOf(coupon)}</Tag>}
                  </div>
                  <Button
                    look="plain"
                    className="justify-self-start"
                    aria-label={`${t.edit}: ${coupon.code}`}
                    onClick={() => setEditing(coupon)}
                  >
                    {t.edit}
                  </Button>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {editing && offers && (
        <CouponForm
          coupon={editing === 'new' ? null : editing}
          courses={offers.data}
          categories={offers.categories ?? []}
          onSaved={(next) => {
            setList(next);
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

/** El día de hoy en este equipo, más unos días: AAAA-MM-DD. */
const dayFromNow = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-');
};

function CouponForm({
  coupon,
  courses,
  categories,
  onSaved,
  onClose,
}: {
  coupon: Coupon | null;
  courses: Offers['data'];
  categories: ScopeCategory[];
  onSaved: (next: Coupon[]) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [draft, setDraft] = useState<CouponInput>(() => ({
    code: coupon?.code ?? '',
    percent: String(coupon?.percent ?? 10),
    courses: coupon?.courses ?? null,
    max_uses: String(coupon?.max_uses ?? 50),
    starts_on: coupon?.starts_on ?? dayFromNow(0),
    ends_on: coupon?.ends_on ?? dayFromNow(30),
    active: coupon?.active ?? true,
  }));
  const form = useSubmit(async () => onSaved(await sales.coupon(coupon?.id ?? null, draft)));
  const change = (next: Partial<CouponInput>) => setDraft((now) => ({ ...now, ...next }));
  const field = (name: 'code' | 'percent' | 'max_uses' | 'starts_on' | 'ends_on') => ({
    value: draft[name],
    error: form.fields[name],
    onChange: (e: { target: { value: string } }) => change({ [name]: e.target.value }),
  });
  return (
    <Dialog title={coupon ? t.editCoupon : t.newCoupon} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.code}
          hint={t.codeHint}
          maxLength={20}
          autoComplete="off"
          autoCapitalize="characters"
          {...field('code')}
        />
        <Field label={t.percent} inputMode="numeric" maxLength={2} {...field('percent')} />
        <Field label={t.endsOn} type="date" {...field('ends_on')} />
        <More
          used={coupon !== null}
          wrong={['courses', 'max_uses', 'starts_on'].some((name) => form.fields[name])}
        >
          <Select
            label={t.validFor}
            options={{ '': say(t.everything), SOME: say(t.someCourses) }}
            value={draft.courses === null ? '' : 'SOME'}
            onChange={(e) => change({ courses: e.target.value === '' ? null : [] })}
          />
          {draft.courses !== null && (
            <CourseScope
              grows={false}
              legend={say(t.couponCourses)}
              courses={courses}
              categories={categories}
              value={{ courses: draft.courses, categories: [] }}
              error={form.fields.courses}
              onChange={({ courses: next }) => change({ courses: next })}
            />
          )}
          <Field label={t.maxUses} inputMode="numeric" maxLength={6} {...field('max_uses')} />
          <Field label={t.startsOn} type="date" {...field('starts_on')} />
          <Check checked={draft.active} onChange={(e) => change({ active: e.target.checked })}>
            {t.active}
          </Check>
        </More>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {t.save}
          </Button>
          <Cancel onClose={onClose}>{t.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
