import { CircleAlert, CircleCheck } from 'lucide-react';
import { useState } from 'react';

import { day } from '../dates';
import { Tag } from '../participation/common';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { received, teacher, type Transfer, type Transfers } from './api';
import { texts } from './texts';

const t = texts.carry;
const r = texts.received;

/** En la cuenta personal de un docente: copiar lo que armó a su institución. */
export function Carry() {
  const [data, error, setData] = useLoad(teacher.transfers, 'transfers');
  const [sent, setSent] = useState(false);
  return (
    <section className="grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-7">
      <header className="grid gap-2">
        <h1 className="text-4xl font-bold">{t.title}</h1>
        <p>{t.about}</p>
      </header>
      {sent && (
        <p role="status" className="bg-ok-soft rounded-2xl p-5">
          {t.asked}
        </p>
      )}
      <Loaded value={data} error={error}>
        {(shown) => (
          <>
            {shown.institutions.length === 0 ? (
              <div className="bg-soft grid justify-items-start gap-3 rounded-2xl p-6">
                <p className="text-lg">{t.none}</p>
                <Link to="/presentar" className="text-brand-ink min-h-11 font-semibold">
                  {t.present}
                </Link>
              </div>
            ) : shown.courses.length === 0 && shown.bank === 0 ? (
              <p className="bg-soft rounded-2xl p-6 text-lg">{t.nothing}</p>
            ) : (
              <Ask
                data={shown}
                onAsked={(next) => {
                  setData(next);
                  setSent(true);
                }}
              />
            )}
            {shown.sent.length > 0 && (
              <section className="grid gap-2">
                <h2 className="text-2xl font-bold">{t.sent}</h2>
                <ul className="divide-line border-line divide-y border-y">
                  {shown.sent.map((x) => (
                    <li key={x.id} className="grid gap-3 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
                        <strong className="break-words">
                          {t.toPlace(x.to, day(x.created_at))}
                        </strong>
                        <Tag warn={x.status === 'FAILED'}>{t.states[x.status]}</Tag>
                      </div>
                      <What of={x} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </Loaded>
    </section>
  );
}

function Ask({ data, onAsked }: { data: Transfers; onAsked: (next: Transfers) => void }) {
  const [to, setTo] = useState(data.institutions[0]?.id ?? '');
  const [courses, setCourses] = useState<string[]>([]);
  const [bank, setBank] = useState(false);
  const [declares, setDeclares] = useState(false);
  const form = useSubmit(async () => {
    const next = await teacher.carry({ to, courses, bank, declares });
    setCourses([]);
    setBank(false);
    setDeclares(false);
    onAsked(next);
  });
  return (
    <form onSubmit={form.onSubmit} noValidate className="grid gap-5">
      {form.message && <Notice>{form.message}</Notice>}
      <Select
        label={t.to}
        options={Object.fromEntries(data.institutions.map((i) => [i.id, i.name]))}
        value={to}
        error={form.fields.to}
        onChange={(e) => setTo(e.target.value)}
      />
      <fieldset className="grid gap-1">
        <legend className="mb-2 font-semibold">{t.what}</legend>
        {data.courses.map((c) => (
          <Check
            key={c.id}
            checked={courses.includes(c.id)}
            onChange={(e) =>
              setCourses(
                e.target.checked ? [...courses, c.id] : courses.filter((id) => id !== c.id),
              )
            }
          >
            {c.title}
          </Check>
        ))}
        {data.bank > 0 && (
          <Check checked={bank} onChange={(e) => setBank(e.target.checked)}>
            {t.bank(data.bank)}
          </Check>
        )}
        {form.fields.courses && <p className="text-bad font-semibold">{form.fields.courses}</p>}
      </fieldset>
      <div className="border-line border-t pt-4">
        <Check
          checked={declares}
          error={form.fields.declares}
          onChange={(e) => setDeclares(e.target.checked)}
        >
          {t.declares}
        </Check>
      </div>
      <Button
        type="submit"
        disabled={form.busy || (courses.length === 0 && !bank)}
        className="justify-self-start"
      >
        {t.ask}
      </Button>
    </form>
  );
}

/** Lo que se pidió o, si ya se copió, qué pasó con cada cosa. */
function What({ of: x }: { of: Transfer }) {
  if (x.report === null)
    return (
      <ul className="list-disc pl-6">
        {x.items.map((i) => (
          <li key={i.id ?? 'bank'} className="break-words">
            {i.title}
          </li>
        ))}
      </ul>
    );
  return (
    <ul className="grid gap-3">
      {x.report.map((line, i) => {
        const Icon = line.done ? CircleCheck : CircleAlert;
        return (
          <li key={i} className="flex gap-3">
            <Icon
              aria-hidden="true"
              className={`mt-0.5 size-5 shrink-0 ${line.done ? 'text-ok' : 'text-warn'}`}
            />
            <div className="min-w-0">
              <p className="break-words">
                <strong>{line.title}</strong>
                <span className="sr-only">. {line.done ? t.ok : t.bad}</span>
              </p>
              {line.note && <p className="break-words">{line.note}</p>}
              {line.left.length > 0 && (
                <>
                  <p className="mt-1 font-semibold">{t.left}</p>
                  <ul className="list-disc pl-5">
                    {line.left.map((text) => (
                      <li key={text} className="break-words">
                        {text}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** En la institución: su administración decide si entra lo que un docente armó por su cuenta. */
export function Received() {
  const [list, error, setList] = useLoad(received.list, 'received');
  return (
    <section className="grid max-w-4xl gap-6">
      <header className="grid gap-2">
        <h1 className="text-4xl font-bold">{r.title}</h1>
        <p>{r.about}</p>
      </header>
      <Loaded value={list} error={error}>
        {(all) =>
          all.length === 0 ? (
            <p className="text-muted text-lg">{r.none}</p>
          ) : (
            <ul className="divide-line border-line divide-y border-y">
              {all.map((x) => (
                <Row key={x.id} of={x} onList={setList} />
              ))}
            </ul>
          )
        }
      </Loaded>
    </section>
  );
}

function Row({ of: x, onList }: { of: Transfer; onList: (next: Transfer[]) => void }) {
  const [refusing, setRefusing] = useState(false);
  const accept = useSubmit(async () => onList(await received.decide(x.id, true)));
  return (
    <li className="grid gap-3 py-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <h2 className="text-xl font-bold break-words">
          {(x.status === 'ASKED' ? r.wants : r.brought)(x.teacher)}
        </h2>
        {x.status !== 'ASKED' && <Tag warn={x.status === 'FAILED'}>{t.states[x.status]}</Tag>}
      </div>
      <What of={x} />
      <p className="text-muted">{r.on(day(x.created_at))}</p>
      {accept.message && <Notice>{accept.message}</Notice>}
      {x.status === 'ASKED' && (
        <div className="flex flex-wrap gap-3">
          <Button onClick={accept.run} disabled={accept.busy}>
            {r.accept}
            <span className="sr-only">: {x.teacher}</span>
          </Button>
          <Button look="plain" onClick={() => setRefusing(true)}>
            {r.reject}
            <span className="sr-only">: {x.teacher}</span>
          </Button>
        </div>
      )}
      {refusing && (
        <Confirm
          title={r.rejectTitle}
          detail={r.rejectDetail}
          action={r.reject}
          onConfirm={() => received.decide(x.id, false).then(onList)}
          onClose={() => setRefusing(false)}
        />
      )}
    </li>
  );
}
