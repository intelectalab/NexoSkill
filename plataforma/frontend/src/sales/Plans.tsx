import { PageActions, PageNote } from '../ui/PageTitle';
import { Cancel } from '../ui/Cancel';
import { Empty } from '../ui/Empty';
import { useState } from 'react';

import type { Person } from '../courses/api';
import { PersonPicker } from '../courses/PersonPicker';
import { day, plainDay } from '../dates';
import { card, Tag } from '../participation/common';
import { Pager, Tabs } from '../support/Tabs';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import {
  money,
  type Plan,
  type PlanInput,
  type Plans as All,
  plans,
  sales,
  type Subscription,
  type SubscriptionStatus,
} from './api';
import { byHand, texts } from './texts';

const t = texts.plan;

/** Los planes por mes y quién los tiene. */
export function Plans() {
  const say = useSay();
  const [shown, error, setShown] = useLoad(plans.all, 'plans');
  const [editing, setEditing] = useState<Plan | 'new' | null>(null);
  const [registering, setRegistering] = useState<Plan | null>(null);
  const [version, setVersion] = useState(0);
  return (
    <Loaded value={shown} error={error}>
      {({ data, offered }) =>
        !offered ? (
          <p className="max-w-prose text-lg">{t.never}</p>
        ) : (
          <div className="grid gap-10">
            <div className="grid gap-6">
              <PageNote>
                {say(t.about)} {say(t.how)}
              </PageNote>
              <PageActions>
                <Button onClick={() => setEditing('new')}>{t.create}</Button>
              </PageActions>
              {data.length === 0 ? (
                <Empty>{t.empty}</Empty>
              ) : (
                <ul className="grid items-start gap-4 xl:grid-cols-2 2xl:grid-cols-3">
                  {data.map((plan) => (
                    <li key={plan.id} className={card}>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="grid min-w-0 flex-1 basis-56 gap-1">
                          <h2 className="text-xl font-bold break-words">{plan.title}</h2>
                          <p>{say(t.picks(plan.included, plan.courses.length))}</p>
                          <p className="text-muted break-words">
                            {plan.courses.map((c) => c.title).join(', ')}
                          </p>
                          <p>{t.people(plan.people)}</p>
                        </div>
                        <div className="grid justify-items-start gap-1 sm:justify-items-end">
                          <span className="text-xl font-bold">{t.monthly(money(plan.price))}</span>
                          {!plan.ready ? (
                            <Tag warn>{say(t.notReady)}</Tag>
                          ) : (
                            !plan.listed && <Tag>{texts.notListed}</Tag>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-3">
                        {plan.ready && (
                          <Button
                            look="plain"
                            aria-label={`${t.register}: ${plan.title}`}
                            onClick={() => setRegistering(plan)}
                          >
                            {t.register}
                          </Button>
                        )}
                        <Button
                          look="plain"
                          aria-label={`${texts.edit}: ${plan.title}`}
                          onClick={() => setEditing(plan)}
                        >
                          {texts.edit}
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Subscribers key={version} />
            {editing && (
              <Edit
                plan={editing === 'new' ? null : editing}
                onDone={(next) => {
                  setShown(next);
                  setEditing(null);
                }}
                onClose={() => setEditing(null)}
              />
            )}
            {registering && (
              <Register
                plan={registering}
                onDone={(next) => {
                  setShown(next);
                  setRegistering(null);
                  setVersion((n) => n + 1);
                }}
                onClose={() => setRegistering(null)}
              />
            )}
          </div>
        )
      }
    </Loaded>
  );
}

function Subscribers() {
  const say = useSay();
  const [status, setStatus] = useState<SubscriptionStatus>('ACTIVE');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [stopping, setStopping] = useState<Subscription | null>(null);
  const [shown, error] = useLoad(
    (signal) =>
      plans.people(status, query.trim(), page, signal).then((p) => ({ ...p, of: status })),
    [status, query.trim(), page, version].join('|'),
  );
  const again = () => setVersion((n) => n + 1);
  return (
    <section className="grid gap-4">
      <h2 className="text-2xl font-bold">{t.subscribers}</h2>
      <div className="tools">
        <Tabs
          label={t.filter}
          options={t.filters}
          value={status}
          count={undefined}
          onChange={(next) => {
            setStatus(next);
            setPage(1);
          }}
        />
        <div>
          <Field
            label={t.search}
            type="search"
            maxLength={100}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>
      <Loaded value={shown} error={error}>
        {({ data, meta, of }) => (
          <>
            {data.length === 0 ? (
              <Empty>{query.trim() === '' ? t.none[of] : t.noMatch}</Empty>
            ) : (
              <ul className="sheet divide-line divide-y">
                {data.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
                    <div className="grid min-w-0 flex-1 basis-56 gap-1">
                      <h3 className="text-lg font-bold break-words">{s.who}</h3>
                      <p className="break-words">
                        {s.title}, {t.monthly(money(s.price))}
                      </p>
                      {s.status === 'ACTIVE' && (
                        <p className="text-muted break-words">
                          {say(t.chose(s.courses.join(', ')))}
                        </p>
                      )}
                      <p>
                        {s.status === 'ENDED'
                          ? t.ended(day(s.ended_at ?? ''))
                          : s.cancelling
                            ? t.until(plainDay(s.renews_on ?? ''))
                            : t.renews(plainDay(s.renews_on ?? ''), s.late)}
                      </p>
                    </div>
                    {s.late && !s.cancelling && <Tag warn>{t.late}</Tag>}
                    {s.status === 'ACTIVE' &&
                      (s.cancelling ? (
                        <Resume subscription={s} onDone={again} />
                      ) : (
                        <Button
                          look="plain"
                          aria-label={`${t.stop}: ${s.who}`}
                          onClick={() => setStopping(s)}
                        >
                          {t.stop}
                        </Button>
                      ))}
                  </li>
                ))}
              </ul>
            )}
            <Pager page={meta.page} pages={meta.pages} onChange={setPage} />
          </>
        )}
      </Loaded>
      {stopping && (
        <Confirm
          title={t.stopTitle(stopping.who)}
          detail={say(t.stopDetail(plainDay(stopping.renews_on ?? '')))}
          action={t.stop}
          onConfirm={async () => {
            await plans.cancel(stopping.id);
            again();
          }}
          onClose={() => setStopping(null)}
        />
      )}
    </section>
  );
}

function Resume({ subscription, onDone }: { subscription: Subscription; onDone: () => void }) {
  const form = useSubmit(async () => {
    await plans.resume(subscription.id);
    onDone();
  });
  const problem = form.message ?? form.fields.plan;
  return (
    <div className="grid gap-2">
      <Button
        look="plain"
        disabled={form.busy}
        aria-label={`${t.resume}: ${subscription.who}`}
        onClick={form.run}
      >
        {t.resume}
      </Button>
      {problem && <Notice>{problem}</Notice>}
    </div>
  );
}

const MOST = 30;

function Edit({
  plan,
  onDone,
  onClose,
}: {
  plan: Plan | null;
  onDone: (next: All) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [offers, error] = useLoad(sales.offers, 'offers');
  const [draft, setDraft] = useState<PlanInput>({
    title: plan?.title ?? '',
    summary: plan?.summary ?? '',
    price: plan?.price ?? '',
    included: plan ? plan.included : 1,
    listed: plan?.listed ?? true,
    courses: plan?.courses.map((c) => c.id) ?? [],
  });
  const change = (next: Partial<PlanInput>) => setDraft((now) => ({ ...now, ...next }));
  const form = useSubmit(async () => onDone(await plans.save(plan?.id ?? null, draft)));
  const problem = form.message ?? error;
  // Lo que ya tenía elegido sigue en la lista aunque ahora haya marcado menos cursos
  const upTo = Math.min(MOST, Math.max(1, draft.courses.length, draft.included ?? 0));
  return (
    <Dialog title={plan ? t.edit : t.create} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        {plan && plan.people > 0 && <p className="text-muted">{say(t.editNote)}</p>}
        {problem && <Notice>{problem}</Notice>}
        <Field
          label={t.name}
          value={draft.title}
          maxLength={120}
          error={form.fields.title}
          onChange={(e) => change({ title: e.target.value })}
        />
        <TextArea
          label={texts.bundleSummary}
          rows={2}
          maxLength={500}
          value={draft.summary}
          error={form.fields.summary}
          onChange={(e) => change({ summary: e.target.value })}
        />
        <Field
          label={t.price}
          inputMode="decimal"
          value={draft.price}
          maxLength={8}
          error={form.fields.price}
          onChange={(e) => change({ price: e.target.value })}
        />
        <fieldset className="grid gap-2">
          <legend className="font-semibold">{say(t.courses)}</legend>
          {offers?.data.length === 0 && <p className="text-muted">{say(texts.noCourses)}</p>}
          <div className="grid max-h-56 gap-1 overflow-y-auto">
            {offers?.data.map((course) => (
              <Check
                key={course.id}
                checked={draft.courses.includes(course.id)}
                onChange={(e) =>
                  change({
                    courses: e.target.checked
                      ? [...draft.courses, course.id]
                      : draft.courses.filter((id) => id !== course.id),
                  })
                }
              >
                {course.title}
              </Check>
            ))}
          </div>
          {form.fields.courses && (
            <p role="alert" className="text-bad font-semibold">
              {form.fields.courses}
            </p>
          )}
        </fieldset>
        <Select
          label={say(t.included)}
          options={Object.fromEntries(
            Array.from({ length: upTo + 1 }, (_, n) => [n, say(t.includedOption(n))]),
          )}
          value={draft.included ?? 0}
          error={form.fields.included}
          onChange={(e) => change({ included: Number(e.target.value) || null })}
        />
        <Check checked={draft.listed} onChange={(e) => change({ listed: e.target.checked })}>
          {texts.offered}
        </Check>
        <Buttons yes={texts.save} busy={form.busy} onClose={onClose} />
      </form>
    </Dialog>
  );
}

/** Alguien pagó su primer mes en persona. */
function Register({
  plan,
  onDone,
  onClose,
}: {
  plan: Plan;
  onDone: (next: All) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const [who, setWho] = useState<Person | null>(null);
  const [method, setMethod] = useState('');
  const [reference, setReference] = useState('');
  const form = useSubmit(async () =>
    onDone(await plans.register(plan.id, { student_id: who?.id ?? '', method, reference })),
  );
  const problem = form.message ?? form.fields.plan;
  return (
    <Dialog title={t.registerTitle(plan.title)} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        <p>{say(t.registerDetail(money(plan.price)))}</p>
        {problem && <Notice>{problem}</Notice>}
        {who ? (
          <div className="grid gap-1">
            <span className="font-semibold">{t.who}</span>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 break-words">
                {who.first_name} {who.last_name}
              </span>
              <Button look="plain" onClick={() => setWho(null)}>
                {texts.change}
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-1">
            <PersonPicker
              role="STUDENT"
              label={t.who}
              exclude={[]}
              action={texts.pick}
              onPick={setWho}
            />
            {form.fields.student_id && (
              <p role="alert" className="text-bad font-semibold">
                {form.fields.student_id}
              </p>
            )}
          </div>
        )}
        <Select
          label={texts.method}
          options={{ '': texts.chooseMethod, ...byHand }}
          value={method}
          error={form.fields.method}
          onChange={(e) => setMethod(e.target.value)}
        />
        <Field
          label={texts.reference}
          value={reference}
          maxLength={40}
          autoComplete="off"
          error={form.fields.reference}
          onChange={(e) => setReference(e.target.value)}
        />
        <Buttons yes={t.yes} busy={form.busy} onClose={onClose} />
      </form>
    </Dialog>
  );
}

function Buttons({ yes, busy, onClose }: { yes: string; busy: boolean; onClose: () => void }) {
  return (
    <div className="flex flex-wrap gap-3">
      <Button type="submit" disabled={busy}>
        {yes}
      </Button>
      <Cancel onClose={onClose}>{texts.cancel}</Cancel>
    </div>
  );
}
