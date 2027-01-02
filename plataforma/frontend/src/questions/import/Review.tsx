import { Empty } from '../../ui/Empty';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';

import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { csv, download } from '../../ui/csv';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { WithFormulas } from '../../ui/RichText';
import { Select } from '../../ui/Select';
import { TextArea } from '../../ui/TextArea';
import type { Bank, UnreadQuestion } from '../api';
import { categoryOptions } from '../categories';
import type { License } from '../images';
import { texts } from '../texts';
import { Compared } from './Card';
import { Saved, type Taken } from './Saved';
import { gather, keyOf, type Listed, type Settings, type Source, withTrait } from './sources';

const t = texts.import.review;
const card = 'border-line bg-surface rounded-2xl border p-5';

/** Lo que el docente decide al revisar, y se manda al guardar. */
export interface Choices {
  author: string;
  license: License | '';
  story: string;
  storyFor: ReadonlySet<string>;
  openings: ReadonlySet<string>;
}
export const noChoices: Choices = {
  author: '',
  license: '',
  story: '',
  storyFor: new Set(),
  openings: new Set(),
};

/** `list`: de cuáles habla. Para elegir, son las que salen; para mirar, salen todas y se abre en la primera de ellas. */
type Seeing = { title: string; list: Listed[]; asks?: 'story' | 'openings'; tip?: boolean };

/** Cómo llegó cada archivo, antes de guardar nada. */
export function Review({
  bank,
  sources,
  busy,
  saved,
  onUndone,
  settings,
  onSettings,
  choices,
  onChoices,
  exams,
  fixed,
  onFix,
  onSave,
  onDrafts,
  onClear,
}: {
  bank: Bank;
  sources: Source[];
  /** Qué se está leyendo o guardando. */
  busy: string | null;
  saved: Taken | null;
  /** Se quitó lo que se acababa de guardar. */
  onUndone: (next: Taken) => void;
  settings: Settings;
  onSettings: (next: Settings) => void;
  choices: Choices;
  onChoices: (next: Choices) => void;
  /** Lo que espera a que se acepte leerlo con IA. */
  exams: ReactNode;
  /** Las que ya se llevó a corregir. */
  fixed: ReadonlySet<string>;
  onFix: (key: string, question: UnreadQuestion) => void;
  onSave: () => void;
  onDrafts: ((published: boolean) => void) | undefined;
  onClear: () => void;
}) {
  const [seeing, setSeeing] = useState<Seeing | null>(null);
  if (sources.length === 0) return <Empty>{t.empty}</Empty>;

  const { ready, repeated } = gather(sources, settings.repeated === 'keep');
  const open = sources.filter((s) => s.state !== 'saved');
  const wrong = sources.flatMap((source) =>
    (source.result?.errors ?? [])
      .map((question) => ({ key: keyOf(source, question.number), source, question }))
      .filter((x) => !fixed.has(x.key)),
  );
  const failed = sources.filter((s) => s.problem !== null);
  const noted = open.filter((s) => (s.notes?.length ?? 0) > 0);
  // Con «Reemplazar» o «Conservar», las del banco también se guardan
  const again = settings.repeated === 'replace' || settings.repeated === 'keep';
  const toSave =
    ready.length + (again ? open.reduce((n, s) => n + (s.result?.repeats.length ?? 0), 0) : 0);
  const images = open.reduce((n, s) => n + (s.result?.images ?? 0), 0);
  const topics = [...new Set(open.flatMap((s) => s.result?.new_topics ?? []))];
  const found = ready.length + wrong.length + repeated;
  /** Lo primero que falta para guardar: por qué, y en qué campo. */
  const missing =
    images > 0 && choices.author.trim() === ''
      ? { why: t.needsAuthor, field: t.author }
      : images > 0 && choices.license === ''
        ? { why: t.needsLicense, field: t.license }
        : null;

  const figures = [
    { name: t.found, n: found, list: null },
    { name: t.ready, n: toSave, list: ready },
    { name: t.wrong, n: wrong.length, list: null },
    { name: t.repeated, n: repeated, list: null },
  ];

  const report = () =>
    download(
      t.reportFile,
      csv([
        t.reportColumns,
        ...failed.map((s) => [s.file.name, '', '', '', s.problem ?? '']),
        ...sources.flatMap((s) => [
          ...(s.result?.errors ?? []).map((q) => [
            s.file.name,
            String(q.number),
            q.line === null ? '' : String(q.line),
            q.name,
            q.message,
          ]),
          ...(s.result?.repeats ?? []).map((q) => [
            s.file.name,
            String(q.number),
            q.line === null ? '' : String(q.line),
            q.name,
            t.alreadyThere,
          ]),
          ...(s.result?.ready ?? [])
            .filter((q) => q.notes.length > 0)
            .map((q) => [
              s.file.name,
              String(q.number),
              q.line === null ? '' : String(q.line),
              q.name,
              q.notes.join(' '),
            ]),
        ]),
      ]),
    );

  return (
    <div className="grid gap-5">
      {busy && (
        <p role="status" className="bg-soft rounded-xl px-4 py-3 font-semibold">
          {busy}
        </p>
      )}
      {saved && !busy && <Saved taken={saved} onChange={onUndone} onSee={onDrafts} />}
      {exams}
      {noted.length > 0 && (
        <ul className="bg-warn-soft grid gap-2 rounded-xl px-4 py-3">
          {noted.map((s) => (
            <li key={s.id} className="break-words">
              <strong>{s.file.name}:</strong> {s.notes?.join(' ')}
            </li>
          ))}
        </ul>
      )}
      {toSave + repeated > 0 && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Select
            label={texts.import.upload.topic}
            options={{ '': texts.import.upload.detect, ...categoryOptions(bank.topics) }}
            value={settings.topic}
            onChange={(e) => onSettings({ ...settings, topic: e.target.value })}
          />
          {repeated > 0 && (
            <Select
              label={texts.import.upload.exists}
              options={texts.import.upload.ways}
              value={settings.repeated}
              onChange={(e) =>
                onSettings({ ...settings, repeated: e.target.value as Settings['repeated'] })
              }
            />
          )}
        </div>
      )}
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {figures.map(({ name, n, list }) => (
          <div key={name} className={`${card} grid content-start gap-1`}>
            <dt className="text-muted">{name}</dt>
            <dd className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-4xl font-bold tabular-nums">{n}</span>
              {list !== null && n > 0 && (
                <Button
                  look="plain"
                  className="px-4"
                  aria-label={`${t.see}: ${name}`}
                  onClick={() => setSeeing({ title: name, list })}
                >
                  {t.see}
                </Button>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {repeated > 0 && !again && (
        <p className="bg-warn-soft rounded-xl px-4 py-3">
          {t.leftOut(repeated, texts.import.upload.ways[settings.repeated], toSave + repeated)}
        </p>
      )}

      {wrong.length + failed.length > 0 && (
        <div
          className={`${card} relative overflow-x-auto`}
          tabIndex={0}
          role="group"
          aria-label={t.wrong}
        >
          <table className="w-full text-left max-sm:block">
            <thead className="max-sm:sr-only">
              <tr className="text-[0.9375rem]">
                {t.columns.map((c, i) => (
                  <th key={c} scope="col" className="pr-4 pb-2">
                    {i === 3 ? <span className="sr-only">{c}</span> : c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="max-sm:block">
              {failed.map((s) => (
                <tr
                  key={s.id}
                  className="border-line border-t align-top max-sm:grid max-sm:gap-2 max-sm:py-3"
                >
                  <td className="max-sm:p-0 py-3 pr-4 font-bold">{t.whole}</td>
                  <td className="max-sm:p-0 py-3 pr-4 break-words">{s.file.name}</td>
                  <td className="max-sm:p-0 py-3 pr-4" colSpan={2}>
                    <Problem text={s.problem ?? t.notRead} />
                  </td>
                </tr>
              ))}
              {wrong.map(({ key, source, question: q }) => (
                <tr
                  key={key}
                  className="border-line border-t align-top max-sm:grid max-sm:gap-2 max-sm:py-3"
                >
                  <td className="max-sm:p-0 py-3 pr-4 font-bold break-words">
                    {q.number}. <WithFormulas text={q.name || texts.import.card.noText} />
                  </td>
                  <td className="max-sm:p-0 py-3 pr-4 break-words">{source.file.name}</td>
                  <td className="max-sm:p-0 py-3 pr-4">
                    <Problem
                      text={
                        q.line === null
                          ? q.message
                          : `${texts.import.card.line(q.line)} ${q.message}`
                      }
                    />
                  </td>
                  <td className="py-2 max-sm:p-0 sm:text-right">
                    {q.before !== '' && (
                      <Button
                        look="plain"
                        className="px-4"
                        aria-label={t.fixOne(q.name)}
                        onClick={() => onFix(key, q)}
                      >
                        {t.fix}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Tips list={ready} onSee={setSeeing} />

      {ready.length > 0 && images > 0 && (
        <section className={`${card} grid gap-4`}>
          <h2 className="text-lg font-bold">{t.images}</h2>
          <p>{t.imagesDetail(images)}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t.author}
              value={choices.author}
              maxLength={200}
              onChange={(e) => onChoices({ ...choices, author: e.target.value })}
            />
            <Select
              label={t.license}
              options={{ '': texts.images.chooseLicense, ...texts.images.licenseNames }}
              value={choices.license}
              onChange={(e) => onChoices({ ...choices, license: e.target.value as License | '' })}
            />
          </div>
        </section>
      )}

      {topics.length > 0 && settings.topic === '' && ready.length > 0 && (
        <NewCategories bank={bank} list={topics} settings={settings} onSettings={onSettings} />
      )}
      {toSave > 0 && (
        <div className="grid gap-4">
          <div className="grid gap-3">
            {ready.length > 0 && ready.every((x) => x.question.level === null) && (
              <div role="status" className="bg-warn-soft grid gap-1 rounded-xl px-4 py-3">
                <p className="font-semibold">{t.noLevelWarning(ready.length)}</p>
                <p>{t.noLevelWhat}</p>
              </div>
            )}
            <div className="grid gap-1 sm:max-w-md">
              <Select
                label={t.level}
                options={{ '': texts.editor.noLevel, ...texts.levels }}
                value={settings.level}
                onChange={(e) => onSettings({ ...settings, level: e.target.value })}
              />
              <p className="text-muted">{t.levelHint}</p>
            </div>
          </div>
          <Publish settings={settings} onSettings={onSettings} />
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        {toSave > 0 && (
          <Button
            onClick={onSave}
            disabled={busy !== null || missing !== null}
            reason={busy === null ? (missing?.why ?? null) : null}
            needs={missing?.field}
          >
            {t.save(toSave, found)}
          </Button>
        )}
        <Button look="plain" onClick={report} disabled={busy !== null}>
          {t.report}
        </Button>
        <Button look="plain" onClick={onClear} disabled={busy !== null}>
          {t.clear}
        </Button>
      </div>

      {seeing && (
        <See
          {...seeing}
          ready={ready}
          choices={choices}
          onChoices={onChoices}
          onClose={() => setSeeing(null)}
        />
      )}
    </div>
  );
}

export function Publish({
  settings,
  onSettings,
}: {
  settings: Settings;
  onSettings: (next: Settings) => void;
}) {
  return (
    <Check
      checked={settings.publish}
      onChange={(e) => onSettings({ ...settings, publish: e.target.checked })}
    >
      <span className="block font-semibold">{t.publish}</span>
      <span className="text-muted block">{t.publishHint}</span>
    </Check>
  );
}

/** Las que trae el archivo o el texto y no están en el banco: todas a la vista, y ninguna se crea sin que se pueda cambiar. */
export function NewCategories({
  bank,
  list,
  settings,
  onSettings,
}: {
  bank: Bank;
  list: string[];
  settings: Settings;
  onSettings: (next: Settings) => void;
}) {
  const put = (path: string, change: { title?: string; topic?: string }) =>
    onSettings({ ...settings, places: { ...settings.places, [path]: change } });
  return (
    <section className={`${card} grid gap-3`}>
      <h2 className="text-lg font-bold">{t.topics(list.length)}</h2>
      <p className="text-muted">{t.topicsHint}</p>
      <ul className="divide-line max-h-96 divide-y overflow-y-auto">
        {list.map((path) => {
          const [name = '', ...above] = path.split(' › ').toReversed();
          const place = settings.places[path] ?? {};
          return (
            <li key={path} className="grid items-center gap-x-4 gap-y-1 py-2 sm:grid-cols-2">
              <div className="min-w-0">
                {above.length > 0 && (
                  <p className="text-muted text-[0.9375rem] break-words">
                    {above.toReversed().join(' › ')} ›
                  </p>
                )}
                <input
                  aria-label={t.rename(path)}
                  value={place.title ?? name}
                  maxLength={150}
                  disabled={place.topic !== undefined}
                  onChange={(e) => put(path, { title: e.target.value })}
                  className="border-line bg-surface min-h-11 w-full rounded-lg border px-3 disabled:opacity-50"
                />
              </div>
              <select
                aria-label={t.place(path)}
                value={place.topic ?? ''}
                onChange={(e) => put(path, e.target.value === '' ? {} : { topic: e.target.value })}
                className="border-line bg-surface min-h-11 min-w-0 self-end rounded-lg border px-3"
              >
                <option value="">{t.create}</option>
                {Object.entries(categoryOptions(bank.topics)).map(([id, title]) => (
                  <option key={id} value={id}>
                    {title}
                  </option>
                ))}
              </select>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const Problem = ({ text }: { text: string }) => (
  <span className="bg-warn-soft text-warn inline-block rounded-xl px-2.5 py-0.5 text-[0.9375rem] font-semibold">
    {text}
  </span>
);

/** Son sugerencias: no cambian nada ni impiden guardar. */
function Tips({ list, onSee }: { list: Listed[]; onSee: (what: Seeing) => void }) {
  const single = list.filter((x) => x.question.kind === 'single');
  const longest = withTrait(single, 'LONGEST');
  const tips: { title: string; detail: string; list: Listed[]; asks?: 'story' | 'openings' }[] = [];
  if (single.length >= 10 && longest.length > single.length * 0.6)
    tips.push({
      title: t.longest(longest.length, single.length),
      detail: t.longestDetail,
      list: longest,
    });
  const noCase = withTrait(list, 'NO_CASE');
  if (noCase.length > 0)
    tips.push({
      title: t.noCase(noCase.length),
      detail: t.noCaseDetail,
      list: noCase,
      asks: 'story',
    });
  const last = withTrait(list, 'LAST');
  if (last.length > 0) tips.push({ title: t.last(last.length), detail: t.lastDetail, list: last });
  const negative = withTrait(list, 'NEGATIVE');
  if (negative.length > 0)
    tips.push({ title: t.negative(negative.length), detail: t.negativeDetail, list: negative });
  const noOpening = withTrait(list, 'NO_OPENING');
  if (noOpening.length > 0)
    tips.push({
      title: t.noOpening(noOpening.length),
      detail: t.noOpeningDetail,
      list: noOpening,
      asks: 'openings',
    });
  // Lo que se cambió o faltó al traerlas, una vez por aviso
  for (const note of new Set(list.flatMap((x) => x.question.notes))) {
    const with_ = list.filter((x) => x.question.notes.includes(note));
    tips.push({ title: note, detail: t.noteDetail(with_.length), list: with_ });
  }
  if (tips.length === 0) return null;
  return (
    <section className={`${card} grid gap-4`}>
      <h2 className="text-lg font-bold">{t.tips}</h2>
      <ul className="grid gap-4">
        {tips.map((tip) => (
          <li key={tip.title} className="flex items-center justify-between gap-4">
            <p className="max-w-[70ch] min-w-0">
              <strong className="block">{tip.title}</strong>
              <span className="text-muted">{tip.detail}</span>
            </p>
            <Button
              look="plain"
              className="shrink-0 px-4"
              aria-label={`${t.see}: ${tip.title}`}
              onClick={() => onSee({ ...tip, tip: true })}
            >
              {t.see}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Las mismas por página que en el banco. */
const PAGE = 30;

function See({
  title,
  list,
  asks,
  tip = false,
  ready,
  choices,
  onChoices,
  onClose,
}: Seeing & {
  /** Todas las del lote: de ahí sale el número de cada una. */
  ready: Listed[];
  choices: Choices;
  onChoices: (next: Choices) => void;
  onClose: () => void;
}) {
  const chosen = asks === 'story' ? choices.storyFor : choices.openings;
  const set = (next: ReadonlySet<string>) =>
    onChoices({ ...choices, ...(asks === 'story' ? { storyFor: next } : { openings: next }) });
  const toggle = (key: string) => {
    const next = new Set(chosen);
    if (!next.delete(key)) next.add(key);
    set(next);
  };
  const placeOf = (key: string) => ready.findIndex((x) => x.key === key);
  const [at, setAt] = useState(() => (tip && list[0] ? Math.max(0, placeOf(list[0].key)) : 0));
  const here = useRef<HTMLDivElement>(null);
  /** Cuenta cada salto: ir dos veces a la misma también lleva. */
  const [jumps, setJumps] = useState(tip ? 1 : 0);
  // Aquí y no más adentro: la ventana, al abrirse, pone el foco en su primer botón
  useEffect(() => {
    if (jumps === 0) return;
    // Solo se desplaza lo del medio: `scrollIntoView` también movería el título de la ventana
    const [one, box] = [here.current, here.current?.closest('.dialog-body')];
    if (one && box)
      box.scrollTop += one.getBoundingClientRect().top - box.getBoundingClientRect().top - 12;
    here.current?.focus({ preventScroll: true });
  }, [jumps]);
  return (
    <Dialog title={title} onClose={onClose} size={asks ? 'wide' : 'full'}>
      {asks ? (
        <div className="grid gap-5">
          {asks === 'story' && (
            <TextArea
              label={t.caseText}
              rows={6}
              maxLength={4000}
              value={choices.story}
              onChange={(e) =>
                onChoices({
                  ...choices,
                  story: e.target.value,
                  // Al empezar, se proponen todas
                  storyFor:
                    choices.story === '' && choices.storyFor.size === 0
                      ? new Set(list.map((x) => x.key))
                      : choices.storyFor,
                })
              }
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-semibold">{asks === 'story' ? t.caseFor : t.openFor}</p>
            <Button look="plain" onClick={() => set(new Set(list.map((x) => x.key)))}>
              {t.all}
            </Button>
          </div>
          {/* Para elegir a cuáles, se tienen que ver todas */}
          {list.map(({ key, question }) => (
            <div key={key} className="flex items-start gap-3">
              <span className="text-muted min-w-8 text-right tabular-nums">
                {placeOf(key) + 1}.
              </span>
              <Check checked={chosen.has(key)} onChange={() => toggle(key)}>
                <WithFormulas text={question.shown.stem} />
              </Check>
            </div>
          ))}
          <Button className="justify-self-start" onClick={onClose}>
            {t.done}
          </Button>
        </div>
      ) : (
        <Pages
          ready={ready}
          at={at}
          here={here}
          onGo={(to) => {
            setAt(Math.min(Math.max(0, to), ready.length - 1));
            setJumps((n) => n + 1);
          }}
          marked={tip ? list.map((x) => placeOf(x.key)).filter((i) => i >= 0) : []}
        />
      )}
    </Dialog>
  );
}

/** Todas las del lote, numeradas y por páginas. `at` es la que se busca, desde 0. */
function Pages({
  ready,
  at,
  marked,
  here,
  onGo: jump,
}: {
  ready: Listed[];
  at: number;
  /** De las que habla el consejo. */
  marked: number[];
  /** La que se busca: ahí va el foco. */
  here: RefObject<HTMLDivElement | null>;
  onGo: (at: number) => void;
}) {
  const total = ready.length;
  const start = Math.floor(at / PAGE) * PAGE;
  const end = Math.min(start + PAGE, total);
  const [wanted, setWanted] = useState('');
  const search = () => {
    if (Number(wanted) >= 1) jump(Math.round(Number(wanted)) - 1);
  };
  const turn = (
    <div className="flex flex-wrap items-center gap-3">
      <Button look="plain" disabled={start === 0} onClick={() => jump(start - PAGE)}>
        {texts.bank.previous}
      </Button>
      <span className="tabular-nums max-sm:order-first max-sm:w-full">
        {t.range(start + 1, end, total)}
      </span>
      <Button look="plain" disabled={end >= total} onClick={() => jump(start + PAGE)}>
        {texts.bank.next}
      </Button>
    </div>
  );
  return (
    <div className="grid gap-5">
      {total > 1 && (
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          {total > PAGE ? turn : <p className="tabular-nums">{t.range(1, total, total)}</p>}
          {/* No es algo escrito que se pierda al cerrar */}
          <div data-saved className="flex items-end gap-2">
            <Field
              label={t.goTo}
              type="number"
              min={1}
              max={total}
              className="max-w-28"
              value={wanted}
              onChange={(e) => setWanted(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                search();
              }}
            />
            <Button look="plain" className="min-h-12" onClick={search}>
              {t.go}
            </Button>
          </div>
        </div>
      )}
      {marked.length > 0 && (
        <div className="bg-soft grid gap-1 rounded-xl px-4 py-2">
          <p className="font-semibold">{t.these}</p>
          <div className="flex max-h-28 flex-wrap gap-x-1 overflow-y-auto">
            {marked.map((i) => (
              <button
                key={i}
                type="button"
                aria-label={t.numbered(i + 1, total)}
                aria-current={i === at ? 'true' : undefined}
                onClick={() => jump(i)}
                className="text-brand-ink aria-[current=true]:text-ink min-h-11 min-w-11 font-semibold tabular-nums underline aria-[current=true]:no-underline"
              >
                {i + 1}
              </button>
            ))}
          </div>
        </div>
      )}
      {ready.slice(start, end).map(({ key, question }, i) => (
        <div
          key={key}
          ref={start + i === at ? here : undefined}
          tabIndex={-1}
          className="outline-none"
        >
          <Compared question={question} place={t.numbered(start + i + 1, total)} />
        </div>
      ))}
      {total > PAGE && turn}
    </div>
  );
}
