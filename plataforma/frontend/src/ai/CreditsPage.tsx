import { type ReactNode, useState } from 'react';

import { PageNote, PageTitle } from '../ui/PageTitle';
import { day } from '../dates';
import { useMay } from '../permissions';
import { navigate } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Switch } from '../ui/Switch';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { ai, type Credits, type MaybeCredits } from './api';
import { goBuy, useBuys } from './Short';
import { ChatSwitch } from './chat/ChatSwitch';
import { Tasks } from './Tasks';
import { credits, many, texts as t } from './texts';
import { Cut } from '../ui/Cut';

const WEEK = 7 * 86_400_000;

export function CreditsPage() {
  const [now, error, setNow] = useLoad(ai.credits, 'creditos');
  const manages = useMay('institution.manage');
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <Loaded value={now} error={error}>
        {(value) =>
          value.open ? (
            <Shown now={value} onNow={setNow} />
          ) : (
            <>
              <PageTitle>{t.title}</PageTitle>
              <p>{manages ? t.closedOwn : t.closed}</p>
              {manages && (
                <Button
                  className="justify-self-start"
                  onClick={() => navigate('/integraciones/ia')}
                >
                  {t.own.start}
                </Button>
              )}
            </>
          )
        }
      </Loaded>
    </section>
  );
}

const Box = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="border-line bg-surface grid content-start gap-4 rounded-2xl border p-5">
    <h2 className="text-xl font-bold">{title}</h2>
    {children}
  </section>
);

function Shown({ now, onNow }: { now: Credits; onNow: (next: MaybeCredits) => void }) {
  const buys = useBuys();
  const manages = useMay('institution.manage') && now.people !== undefined;
  const [asked, setAsked] = useState(now.asked);
  const ask = useSubmit(async () => {
    await ai.askForMore(null);
    setAsked(true);
  });
  // Al abrir la página: no hace falta que cambie mientras se mira
  const [soonest] = useState(() => new Date(Date.now() + WEEK).toISOString());
  const ending = now.lots.filter((l) => new Date(l.expires_at) < new Date(soonest));
  const days = new Set(ending.map((l) => l.expires_at.slice(0, 10)));
  const most = now.people?.[0]?.used ?? 1;
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-2">
          <PageTitle>{t.title}</PageTitle>
          <PageNote>
            {t.about} {!now.own && now.monthly !== null && t.monthly(now.monthly)}
          </PageNote>
        </div>
        {/* Con la cuenta de la institución no hay créditos que comprar ni que pedir */}
        {!now.own && (
          <div className="flex flex-wrap gap-3">
            {buys ? (
              <Button onClick={goBuy}>{t.buy}</Button>
            ) : (
              now.people === undefined &&
              !asked && (
                <Button disabled={ask.busy} onClick={ask.run}>
                  {t.askMore}
                </Button>
              )
            )}
          </div>
        )}
      </header>
      {ask.message && <Notice>{ask.message}</Notice>}
      {asked && !buys && (
        <p role="status" className="bg-ok-soft rounded-xl p-4">
          {t.asked}
        </p>
      )}
      {!now.own && ending.length > 0 && (
        <p className="bg-warn-soft rounded-xl p-4">
          {t.ends(
            ending.reduce((n, l) => n + l.remaining, 0),
            days.size === 1 ? (ending[0]?.expires_at ?? null) : null,
          )}
        </p>
      )}
      <dl className="border-line bg-surface grid gap-6 rounded-2xl border p-6 sm:grid-cols-2">
        {now.own ? (
          <div className="grid content-start gap-1">
            <dt className="text-xl font-bold">{t.own.paid}</dt>
            <dd>{t.own.paidDetail}</dd>
          </div>
        ) : (
          <div className="grid content-start gap-1">
            <dt className="text-muted">{t.left}</dt>
            <dd className="text-5xl font-bold tabular-nums">{many(now.balance)}</dd>
            <dd>
              {now.lots.length === 0 ? (
                t.none
              ) : (
                <ul>
                  {now.lots.map((l) => (
                    <li key={`${l.source}${l.expires_at}`}>{t.lot(l)}</li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
        )}
        <div className="grid content-start gap-1">
          <dt className="text-muted">{manages ? t.used : t.yours}</dt>
          <dd className="text-5xl font-bold tabular-nums">{many(now.used)}</dd>
          {now.people === undefined && now.teacher_limit > 0 && (
            <dd>{t.yourLimit(now.teacher_limit)}</dd>
          )}
        </div>
      </dl>
      <Tasks />
      {manages && now.requests && now.requests.length > 0 && (
        <Box title={t.requests}>
          <ul className="divide-line divide-y">
            {now.requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="grid">
                  <strong className="break-words">{r.name}</strong>
                  <span className="text-muted">
                    {t.request(r.needed)}, {day(r.created_at)}
                  </span>
                </span>
                <Button
                  look="plain"
                  aria-label={t.answeredTo(r.name)}
                  onClick={() => void ai.answer(r.id).then(onNow, () => undefined)}
                >
                  {t.answered}
                </Button>
              </li>
            ))}
          </ul>
        </Box>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        {now.people && (
          <Box title={t.who}>
            {now.people.length === 0 && <p className="text-muted">{t.nobody}</p>}
            <ul className="grid gap-3">
              {now.people.map((p, i) => (
                <li key={i} className="grid gap-1.5">
                  <span className="flex justify-between gap-3">
                    <strong className="min-w-0 break-words">{p.name}</strong>
                    <span className="shrink-0 tabular-nums">{credits(p.used)}</span>
                  </span>
                  <span aria-hidden="true" className="bg-soft block h-2 rounded-full">
                    <span
                      className="bg-brand block h-full rounded-full"
                      style={{ width: `${String((p.used / most) * 100)}%` }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          </Box>
        )}
        <Box title={t.spent}>
          <ul className="divide-line divide-y">
            {Object.entries(t.tariff).map(([code, [name, about]]) => (
              <li key={code} className="flex justify-between gap-4 py-2">
                <span className="grid">
                  <strong>{name}</strong>
                  <span className="text-muted">{about}</span>
                </span>
                <span className="shrink-0 tabular-nums">
                  {credits(now.tariff[code as keyof typeof t.tariff])}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-muted">{t.notCharged}</p>
        </Box>
        {manages && <Control now={now} onNow={onNow} />}
        {manages && now.helps?.can && <Helps now={now} helps={now.helps} onNow={onNow} />}
      </div>
      <section className="grid gap-3">
        <h2 className="text-2xl font-bold">{t.movements}</h2>
        <Cut shown={now.movements.length} total={now.movements_total} last />
        {now.movements.length === 0 ? (
          <p className="text-muted">{t.noMovements}</p>
        ) : (
          <ul className="sheet divide-line divide-y">
            {now.movements.map((m, i) => (
              <li key={i} className="flex justify-between gap-4 py-3">
                <span className="grid min-w-0">
                  <span className="font-semibold break-words">{m.detail}</span>
                  <span className="text-muted">
                    {day(m.at)}, {m.who}
                    {m.own && `, ${t.own.each}`}
                  </span>
                </span>
                <strong className={`shrink-0 tabular-nums ${m.credits > 0 ? 'text-ok' : ''}`}>
                  {m.credits > 0 ? '+' : '−'}
                  {many(Math.abs(m.credits))}
                </strong>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function Control({ now, onNow }: { now: Credits; onNow: (next: MaybeCredits) => void }) {
  const [low, setLow] = useState(String(now.low_balance));
  const [limit, setLimit] = useState(String(now.teacher_limit));
  const [saved, setSaved] = useState(false);
  const form = useSubmit(async () => {
    onNow(await ai.configure(Number(low), Number(limit)));
    setSaved(true);
  });
  const change = (set: (value: string) => void) => (value: string) => {
    setSaved(false);
    set(value);
  };
  return (
    <Box title={t.control}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.low}
          type="number"
          min={0}
          inputMode="numeric"
          value={low}
          error={form.fields.low_balance}
          onChange={(e) => change(setLow)(e.target.value)}
        />
        <Field
          label={t.limit}
          hint={t.noLimit}
          type="number"
          min={0}
          inputMode="numeric"
          value={limit}
          error={form.fields.teacher_limit}
          onChange={(e) => change(setLimit)(e.target.value)}
        />
        <div className="flex items-center gap-4">
          <Button type="submit" disabled={form.busy}>
            {t.save}
          </Button>
          {saved && <span role="status">{t.saved}</span>}
        </div>
      </form>
      <Link
        to="/integraciones/ia"
        className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold underline"
      >
        {now.own ? t.own.manage : t.own.offer}
      </Link>
    </Box>
  );
}

/** La ayuda para quien estudia: apagada hasta que la administración la enciende, y siempre con un máximo. */
function Helps({
  now,
  helps,
  onNow,
}: {
  now: Credits;
  helps: NonNullable<Credits['helps']>;
  onNow: (next: MaybeCredits) => void;
}) {
  const say = useSay();
  const [limit, setLimit] = useState(String(helps.limit));
  const [saved, setSaved] = useState(false);
  const save = async (on: boolean) => {
    setSaved(false);
    onNow(
      await ai.configure(now.low_balance, now.teacher_limit, {
        student_on: on,
        student_limit: Number(limit),
      }),
    );
    setSaved(true);
  };
  const turn = useSubmit(() => save(!helps.on));
  const form = useSubmit(() => save(helps.on));
  return (
    <Box title={say(t.helps.title)}>
      <p>{t.helps.about}</p>
      <Switch
        label={helps.on ? t.helps.on : t.helps.off}
        name={say(t.helps.title)}
        on={helps.on}
        onChange={turn.run}
      />
      {(turn.message ?? form.message) && <Notice>{turn.message ?? form.message}</Notice>}
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        <Field
          label={say(t.helps.limit)}
          hint={t.helps.limitHint}
          type="number"
          min={1}
          max={1000}
          inputMode="numeric"
          value={limit}
          error={form.fields.student_limit ?? turn.fields.student_limit}
          onChange={(e) => {
            setSaved(false);
            setLimit(e.target.value);
          }}
        />
        <div className="flex items-center gap-4">
          <Button type="submit" look="plain" disabled={form.busy || turn.busy}>
            {t.save}
          </Button>
          {saved && <span role="status">{t.saved}</span>}
        </div>
      </form>
      <p className="text-muted">{say(t.helps.used(helps.used, helps.students))}</p>
      <ChatSwitch helps={helps.on} />
    </Box>
  );
}
