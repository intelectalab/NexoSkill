import { Printer, X } from 'lucide-react';
import { useContext, useId, useRef, useState } from 'react';

import { courses, groups, type Person } from '../courses/api';
import { PersonPicker } from '../courses/PersonPicker';
import { day } from '../dates';
import { TemplateContext, useSay } from '../template';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Empty } from '../ui/Empty';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { MenuTitle, PageNote } from '../ui/PageTitle';
import { Select } from '../ui/Select';
import { Status } from '../ui/Status';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { cards, type StudentCard, type Whose } from './api';
import { inTwo, texts } from './texts';

const t = texts.print;
const BY_HAND = 'people';

/** Los carnés de una sección, de un curso o de quienes se elija: se ven, se imprimen y se cambian. */
export function CardsPage() {
  const say = useSay();
  const [places, error] = useLoad(
    (signal) => Promise.all([groups.list(signal), courses.list('', signal)]),
    'places',
  );
  const [place, setPlace] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [list, setList] = useState<StudentCard[] | null>(null);
  const [total, setTotal] = useState(0);
  const [changing, setChanging] = useState<StudentCard | null>(null);
  const turn = useRef(0);

  const make = useSubmit(async () => {
    const mine = ++turn.current;
    const [kind = '', id = ''] = place.split(':');
    const whose: Whose =
      kind === BY_HAND
        ? { student_ids: people.map((p) => p.id) }
        : kind === 'group'
          ? { group_id: id }
          : { course_id: id };
    setList(null);
    let all: StudentCard[] = [];
    for (let page = 1; ; page++) {
      const part = await cards.prepare(whose, page);
      // Ya se pidió otra lista
      if (mine !== turn.current) return;
      all = [...all, ...part.data];
      setList(all);
      setTotal(part.total);
      if (part.data.length === 0 || all.length >= part.total) return;
    }
  });
  const put = (next: StudentCard) =>
    setList((now) => now?.map((c) => (c.id === next.id ? next : c)) ?? null);

  const waiting = make.busy;
  return (
    <section className="grid gap-6 print:block">
      <div className="grid gap-6 print:hidden">
        <MenuTitle>{t.title}</MenuTitle>
        <PageNote>{t.detail}</PageNote>
        <Loaded value={places} error={error}>
          {([sections, all]) => (
            <form onSubmit={make.onSubmit} className="grid max-w-xl gap-4" noValidate>
              <Select
                label={t.who}
                value={place}
                onChange={(e) => {
                  turn.current++;
                  setPlace(e.target.value);
                  setList(null);
                }}
                options={{
                  '': say(t.choose),
                  ...(sections.length > 0 && {
                    [t.groups]: Object.fromEntries(
                      sections.map((g) => [`group:${g.id}`, g.name] as const),
                    ),
                  }),
                  ...(all.length > 0 && {
                    [say(t.courses)]: Object.fromEntries(
                      all.map((c) => [`course:${c.id}`, c.title] as const),
                    ),
                  }),
                  [BY_HAND]: say(t.byHand),
                }}
              />
              {place === BY_HAND && (
                <div className="grid gap-3">
                  <PersonPicker
                    role="STUDENT"
                    label={t.search}
                    exclude={people.map((p) => p.id)}
                    action={t.add}
                    onPick={(p) => setPeople([...people, p])}
                  />
                  <ul className="flex flex-wrap gap-2 empty:hidden">
                    {people.map((p) => (
                      <li
                        key={p.id}
                        className="bg-soft flex min-w-0 items-center rounded-full pl-4 font-semibold"
                      >
                        <span className="min-w-0 break-words">
                          {p.first_name} {p.last_name}
                        </span>
                        <button
                          type="button"
                          aria-label={t.remove(`${p.first_name} ${p.last_name}`)}
                          onClick={() => setPeople(people.filter((one) => one.id !== p.id))}
                          className="grid size-11 shrink-0 place-items-center rounded-full"
                        >
                          <X aria-hidden="true" className="size-5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <Button
                type="submit"
                className="justify-self-start"
                disabled={waiting || place === '' || (place === BY_HAND && people.length === 0)}
              >
                {t.make}
              </Button>
              {(make.message ?? Object.values(make.fields)[0]) && (
                <Notice>{make.message ?? Object.values(make.fields)[0]}</Notice>
              )}
            </form>
          )}
        </Loaded>
        {list !== null &&
          (list.length === 0 ? (
            <Empty>{t.empty}</Empty>
          ) : (
            <div className="grid justify-items-start gap-2">
              <p role="status" className="font-semibold">
                {waiting ? t.loading(list.length, total) : t.ready(list.length)}
              </p>
              <Button disabled={waiting} onClick={() => window.print()}>
                <Printer aria-hidden="true" className="-ml-1 inline size-5" /> {t.print}
              </Button>
              <p className="text-muted max-w-[70ch]">{t.printDetail}</p>
            </div>
          ))}
      </div>
      {list !== null && list.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,85mm),85mm))] gap-5 print:grid-cols-[repeat(3,85mm)] print:gap-0">
          {list.map((c) => (
            <li
              key={c.id}
              className={`grid content-start gap-2 break-inside-avoid ${c.card ? '' : 'print:hidden'}`}
            >
              {c.card ? (
                <Paper name={c.name} code={c.card.code} qr={c.card.qr} />
              ) : (
                <div className="border-line grid justify-items-start gap-2 rounded-xl border border-dashed p-4">
                  <strong className="text-lg break-words">{c.name}</strong>
                  <Status tone="bad">{t.none}</Status>
                  <Remake student={c} onMade={put} />
                </div>
              )}
              <div className="print:hidden">
                {c.before && (
                  <p className="text-muted text-[0.9375rem]">
                    {t.before(inTwo(c.before.code), day(c.before.until))}
                  </p>
                )}
                {c.card && (
                  <button
                    type="button"
                    aria-label={`${t.change}: ${c.name}`}
                    onClick={() => setChanging(c)}
                    className="text-brand-ink min-h-11 font-semibold underline"
                  >
                    {t.change}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {changing && (
        <Change
          student={changing}
          onDone={(next) => {
            put(next);
            setChanging(null);
          }}
          onClose={() => setChanging(null)}
        />
      )}
    </section>
  );
}

/** El carné, del tamaño de una tarjeta de banco. Siempre claro: se imprime en papel. */
function Paper({ name, code, qr }: { name: string; code: string; qr: string }) {
  const { place } = useContext(TemplateContext);
  return (
    <article className="border-muted scheme-light grid h-[54mm] w-[85mm] max-w-full grid-rows-[auto_1fr] overflow-hidden border border-dashed bg-white text-black [print-color-adjust:exact]">
      <p className="bg-brand text-on-brand flex min-h-[10mm] items-center gap-2 px-[4mm] py-[1.5mm]">
        {place?.logo && (
          <img
            src={place.logo}
            alt=""
            className="size-[8mm] shrink-0 rounded-sm bg-white object-contain p-px"
          />
        )}
        <span className="line-clamp-2 min-w-0 text-[3.4mm] leading-tight font-bold">
          {place?.name}
        </span>
      </p>
      <div className="grid grid-cols-[1fr_34mm] items-center gap-[2mm] pr-[2mm] pl-[4mm]">
        <strong className="line-clamp-4 min-w-0 text-[4.6mm] leading-tight break-words">
          {name}
        </strong>
        <div className="grid justify-items-center">
          <img
            src={`data:image/svg+xml;utf8,${encodeURIComponent(qr)}`}
            alt={t.qr(name)}
            className="size-[34mm]"
          />
          <p className="-mt-[1mm] font-mono text-[4.2mm] leading-none font-bold whitespace-nowrap">
            <span className="sr-only">{t.code}: </span>
            {inTwo(code)}
          </p>
        </div>
      </div>
    </article>
  );
}

/** A quien se le anuló y ahora sí necesita uno. */
function Remake({
  student,
  onMade,
}: {
  student: StudentCard;
  onMade: (next: StudentCard) => void;
}) {
  const form = useSubmit(async () => {
    const [made] = await cards.another(student.id);
    if (made) onMade(made);
  });
  return (
    <>
      <Button
        look="plain"
        disabled={form.busy}
        aria-label={`${t.another}: ${student.name}`}
        onClick={form.run}
      >
        {t.another}
      </Button>
      {form.message && <Notice>{form.message}</Notice>}
    </>
  );
}

function Change({
  student: { name, card, before },
  onDone,
  onClose,
}: {
  student: StudentCard;
  onDone: (next: StudentCard) => void;
  onClose: () => void;
}) {
  if (!card) return null;
  return (
    <Dialog title={t.changeOf(name)} onClose={onClose}>
      <div className="grid gap-5">
        <p>{t.changeDetail}</p>
        <Choice
          label={t.lost}
          detail={t.lostDetail}
          run={() => cards.renew(card.id, 0)}
          onDone={onDone}
        />
        <Choice
          label={t.worn}
          detail={t.wornDetail}
          run={() => cards.renew(card.id, 7)}
          onDone={onDone}
        />
        <Choice
          label={t.revoke}
          detail={t.revokeDetail}
          run={() => cards.revoke(card.id)}
          onDone={onDone}
        />
        {before && (
          <Choice
            label={`${t.revokeBefore}, ${inTwo(before.code)}`}
            detail={t.revokeBeforeDetail}
            run={() => cards.revoke(before.id)}
            onDone={onDone}
          />
        )}
      </div>
    </Dialog>
  );
}

function Choice({
  label,
  detail,
  run,
  onDone,
}: {
  label: string;
  detail: string;
  run: () => Promise<StudentCard>;
  onDone: (next: StudentCard) => void;
}) {
  const id = useId();
  const form = useSubmit(async () => onDone(await run()));
  return (
    <div className="grid gap-1">
      <Button look="plain" disabled={form.busy} aria-describedby={id} onClick={form.run}>
        {label}
      </Button>
      <p id={id} className="text-muted">
        {detail}
      </p>
      {form.message && <Notice>{form.message}</Notice>}
    </div>
  );
}
