import { PageNote, PageTitle } from '../ui/PageTitle';
import { ArrowDown, ArrowUp, Plus } from 'lucide-react';
import { useRef, useState } from 'react';

import { when } from '../dates';
import { asApiError } from '../http';
import type { Institution } from '../institution/api';
import { moved } from '../questions/kinds/rows';
import { hrefOf } from '../router';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Switch } from '../ui/Switch';
import { HistoryButtons, useHistory } from '../ui/live/History';
import { SaveButton, SaveGuard } from '../ui/SaveButton';
import { SavePageContext, useSavePage, useSavePart } from '../ui/saving';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Kind, type Page, type Section, type Setup, type State, web } from './api';
import { PublicPage } from './PublicPage';
import { SectionForm } from './SectionForm';
import { KeepSection, MySections } from './MySections';
import { Ready } from './Ready';
import { freeId, KINDS, nameOf, newSection, ONCE } from './sections';
import { texts } from './texts';
import { Versions } from './Versions';
import { WholePage } from './WholePage';

const t = texts.edit;
const card = 'border-box-line bg-box grid content-start gap-3 rounded-2xl border p-4';

/** Donde la administración arma la página que ve cualquiera antes de ingresar. */
export function WebEditor({
  institution,
  onTurn,
}: {
  institution: Institution;
  onTurn: (open: boolean) => void;
}) {
  const [setup, error, setSetup] = useLoad(web.setup, 'web');
  // Al volver a una versión se empieza de nuevo con ella
  const [round, setRound] = useState(0);
  return (
    <Loaded value={setup} error={error}>
      {(loaded) => (
        <Editor
          key={round}
          setup={loaded}
          institution={institution}
          onTurn={onTurn}
          onBack={(next) => {
            setSetup(next);
            setRound((n) => n + 1);
          }}
        />
      )}
    </Loaded>
  );
}

function Editor({
  setup,
  institution,
  onTurn,
  onBack,
}: {
  setup: Setup;
  institution: Institution;
  onTurn: (open: boolean) => void;
  onBack: (setup: Setup) => void;
}) {
  const own = setup.own_brand;
  const [page, setPage] = useState(setup.draft);
  const [state, setState] = useState<State>(setup);
  const [chosen, setChosen] = useState(setup.draft.sections[0]?.id ?? '');
  const [phone, setPhone] = useState(false);
  const [open, setOpen] = useState<'versions' | 'add' | 'remove' | 'ready' | 'keep' | null>(null);
  const [refused, setRefused] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const form = useRef<HTMLElement>(null);
  /** El borrador como quedó guardado, para saber si queda algo por guardar. */
  const kept = useRef(setup.draft);
  const saving = useSavePage('pagina-publica');
  const draft = useSavePart<Page>(saving, 'page', async (change) => {
    setState(await web.save(change));
    kept.current = { ...kept.current, ...change };
  });
  const history = useHistory(page, (whole) => {
    setPage(whole);
    setRefused({});
    setDone(false);
    draft.change(whole, kept.current);
  });
  const change = (next: Partial<Page>, tag = '') => {
    history.mark(tag);
    setPage((now) => ({ ...now, ...next }));
    setRefused({});
    setDone(false);
    draft.change(next, kept.current);
  };
  const setSections = (sections: Section[], tag = '') => change({ sections }, tag);
  const publish = useSubmit(async () => {
    // Publicar ahora dejaría afuera lo que no se pudo guardar
    if (!(await saving.save())) return;
    try {
      const next = await web.publish();
      setState(next);
      setDone(true);
      onTurn(true);
    } catch (e) {
      const { fields } = asApiError(e);
      const at = Object.keys(fields)
        .map((name) => /^sections\.(\d+)\./.exec(name)?.[1])
        .find((n) => n !== undefined);
      const wrong = at === undefined ? undefined : page.sections[Number(at)];
      if (!wrong) throw e;
      setRefused(fields);
      setChosen(wrong.id);
    }
  });
  const turn = useSubmit(async () => {
    const next = await web.turn(!state.open);
    setState(next);
    setDone(false);
    onTurn(next.open);
  });

  const at = page.sections.findIndex((s) => s.id === chosen);
  const section = page.sections[at];
  const fields = { ...draft.fields, ...refused };
  const problems = Object.keys(draft.fields).length > 0;
  const wrong = Object.keys(fields).some((name) => name.startsWith(`sections.${String(at)}.`));
  /** Lo mal escrito puede ser de una sección que no está abierta. */
  const showWrong = () => {
    const n = Object.keys(saving.fields('page'))
      .map((name) => /^sections\.(\d+)\./.exec(name)?.[1])
      .find((found) => found !== undefined);
    const one = n === undefined ? undefined : page.sections[Number(n)];
    if (one) setChosen(one.id);
  };
  const missing = KINDS.filter(
    (kind) =>
      (!ONCE.includes(kind) || page.sections.every((s) => s.kind !== kind)) &&
      (!['PLANS', 'ASK'].includes(kind) || setup.sells),
  );
  const edit = (id: string) => {
    setChosen(id);
    // En un celular el formulario queda más abajo
    form.current?.scrollIntoView({ block: 'nearest' });
  };
  /** Dónde va la que se agrega. Null: al final. */
  const [after, setAfter] = useState<string | null>(null);
  const place = (section: Section, after: string | null) => {
    const id = freeId(section.kind, page.sections);
    const at = after === null ? -1 : page.sections.findIndex((s) => s.id === after);
    const where = at === -1 ? page.sections.length : at + 1;
    setSections([
      ...page.sections.slice(0, where),
      { ...section, id },
      ...page.sections.slice(where),
    ]);
    setChosen(id);
    setOpen(null);
  };
  const add = (kind: Kind) => place(newSection(kind, ''), after);
  const icon =
    'hover:bg-soft grid h-6 w-8 shrink-0 place-items-center rounded-md disabled:opacity-30';

  return (
    <SavePageContext value={saving}>
      <section className="grid gap-5">
        <SaveGuard
          page={saving}
          onRecover={({ page: left = {} }) => {
            history.mark();
            setPage((now) => ({ ...now, ...left }));
          }}
        />
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="grid min-w-0 gap-1">
            <PageTitle>{t.title}</PageTitle>
            <PageNote>{t.about}</PageNote>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <HistoryButtons undo={history.undo} redo={history.redo} />
            <div
              role="group"
              aria-label={t.device}
              className="border-line rounded-button flex overflow-hidden border"
            >
              {[false, true].map((small) => (
                <button
                  key={String(small)}
                  type="button"
                  aria-pressed={phone === small}
                  onClick={() => setPhone(small)}
                  className="aria-pressed:bg-side aria-pressed:text-side-ink not-aria-pressed:hover:bg-soft min-h-12 px-3 font-semibold"
                >
                  {small ? t.phone : t.desktop}
                </button>
              ))}
            </div>
            {own && (
              <Button look="plain" className="px-4" onClick={() => setOpen('ready')}>
                {texts.ready.open}
              </Button>
            )}
            <Button look="plain" className="px-4" onClick={() => setOpen('versions')}>
              {t.versions}
            </Button>
            <Button onClick={publish.run} disabled={publish.busy || problems}>
              {t.publish}
            </Button>
          </div>
        </header>

        <div className="bg-page sticky top-15 z-10 flex flex-wrap items-center gap-x-6 gap-y-1 py-1">
          <SaveButton page={saving} onWrong={showWrong} />
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <p role="status" className={done ? 'text-ok font-semibold' : ''}>
            {done
              ? t.published
              : [
                  state.published_at === null
                    ? t.never
                    : state.open
                      ? t.on(when(state.published_at))
                      : t.off,
                  state.published_at !== null && state.changed && t.pending,
                ]
                  .filter(Boolean)
                  .join(' · ')}
          </p>
          {state.open && (
            <a
              href={hrefOf('/')}
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand-ink flex min-h-11 items-center font-semibold"
            >
              {t.see}
            </a>
          )}
          {state.published_at !== null && (
            <Switch label={t.turn} on={state.open} onChange={() => !turn.busy && turn.run()} />
          )}
        </div>
        {(publish.message ?? turn.message) && <Notice>{publish.message ?? turn.message}</Notice>}
        {fields.sections && <Notice>{fields.sections}</Notice>}
        {!own && <p className="bg-soft rounded-xl p-4">{t.locked}</p>}

        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[20.5rem_minmax(0,1fr)]">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
            <section className={card}>
              <h2 className="text-lg font-bold">{t.sections}</h2>
              <ul className="grid gap-2">
                {page.sections.map((s, i) => {
                  const name = nameOf(s);
                  return (
                    <li
                      key={s.id}
                      className={`flex min-h-13 items-center gap-1 rounded-xl border py-1 pr-2 pl-3 ${s.id === chosen ? 'border-brand-ink bg-soft' : 'border-line bg-surface'}`}
                    >
                      <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5">
                        <input
                          type="checkbox"
                          disabled={!own}
                          checked={s.on}
                          onChange={(e) =>
                            setSections(
                              page.sections.map((one) =>
                                one.id === s.id ? { ...one, on: e.target.checked } : one,
                              ),
                            )
                          }
                          className="accent-brand size-5 shrink-0"
                        />
                        <span className="min-w-0 leading-tight break-words">{name}</span>
                      </label>
                      {own && (
                        <span className="grid shrink-0">
                          <button
                            type="button"
                            className={icon}
                            aria-label={t.up(name)}
                            disabled={i === 0}
                            onClick={() => setSections(moved(page.sections, i, i - 1))}
                          >
                            <ArrowUp aria-hidden="true" className="size-4" />
                          </button>
                          <button
                            type="button"
                            className={icon}
                            aria-label={t.down(name)}
                            disabled={i === page.sections.length - 1}
                            onClick={() => setSections(moved(page.sections, i, i + 1))}
                          >
                            <ArrowDown aria-hidden="true" className="size-4" />
                          </button>
                        </span>
                      )}
                      <button
                        type="button"
                        aria-label={`${t.edit}: ${name}`}
                        aria-pressed={s.id === chosen}
                        onClick={() => edit(s.id)}
                        className="border-line hover:bg-soft rounded-button min-h-10 shrink-0 border px-2.5 font-semibold"
                      >
                        {t.edit}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {own && page.sections.length < 20 && (
                <Button
                  look="plain"
                  className="text-left"
                  onClick={() => {
                    setAfter(null);
                    setOpen('add');
                  }}
                >
                  <Plus aria-hidden="true" className="-mt-0.5 -ml-1 inline size-5" /> {t.add}
                </Button>
              )}
            </section>

            {section && (
              <section ref={form} aria-labelledby="editando" className={card}>
                <h2 id="editando" className="text-lg font-bold break-words">
                  {nameOf(section)}
                </h2>
                {/* Se escribe sobre la página; aquí está lo demás, y lo mismo en forma de lista */}
                <details open={wrong} key={String(wrong)}>
                  <summary className="min-h-11 cursor-pointer content-center font-semibold">
                    {t.asForm}
                  </summary>
                  <div className="grid gap-3 py-2">
                    <SectionForm
                      key={section.id}
                      section={section}
                      images={own}
                      sells={setup.sells || setup.courses.length > 0}
                      error={(field) => fields[`sections.${String(at)}.${field}`]}
                      onChange={(next) =>
                        setSections(
                          page.sections.map((s) => (s.id === section.id ? { ...s, ...next } : s)),
                          `form.${section.id}`,
                        )
                      }
                    />
                  </div>
                </details>
                {own && page.sections.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setOpen('remove')}
                    className="text-bad min-h-11 justify-self-start font-semibold underline"
                  >
                    {t.remove}
                  </button>
                )}
              </section>
            )}

            <section className={card}>
              <h2 className="text-lg font-bold">{t.whole}</h2>
              <WholePage page={page} own={own} fields={fields} onChange={change} />
            </section>
          </div>

          <section aria-label={t.preview} className="min-w-0 max-xl:order-first">
            <p className="text-muted mb-2">{own ? t.touch : t.touchWords}</p>
            <div
              className={`border-line overflow-hidden rounded-2xl border pb-6 ${phone ? 'max-w-[24.375rem]' : ''}`}
            >
              <PublicPage
                preview
                edit={{
                  own,
                  chosen,
                  onChoose: setChosen,
                  onSection: (id, next, tag) =>
                    setSections(
                      page.sections.map((s) => (s.id === id ? { ...s, ...next } : s)),
                      tag,
                    ),
                  onPage: change,
                  onMove: (id, to) => {
                    const [from, where] = [id, to].map((x) =>
                      page.sections.findIndex((s) => s.id === x),
                    );
                    if (from !== undefined && where !== undefined && from >= 0 && where >= 0)
                      setSections(moved(page.sections, from, where));
                  },
                  onStep: (id, by) => {
                    // Las ocultas no cuentan: se pasa a la siguiente que se ve
                    const from = page.sections.findIndex((s) => s.id === id);
                    let to = from + by;
                    while (page.sections[to] && !page.sections[to]?.on) to += by;
                    if (page.sections[to]) setSections(moved(page.sections, from, to));
                  },
                  onHide: (id) =>
                    setSections(page.sections.map((s) => (s.id === id ? { ...s, on: false } : s))),
                  onRemove: (id) => {
                    setChosen(id);
                    setOpen('remove');
                  },
                  onAdd: (id) => {
                    setAfter(id);
                    setOpen('add');
                  },
                  onCopy:
                    page.sections.length < 20
                      ? (id) => {
                          const one = page.sections.find((s) => s.id === id);
                          if (one) place(one, id);
                        }
                      : null,
                  onKeep: (id) => {
                    setChosen(id);
                    setOpen('keep');
                  },
                }}
                owner={institution}
                page={page}
                stock={setup}
                country={institution.country}
                onAsk={() => undefined}
                onBuy={() => undefined}
                onEnter={() => undefined}
                onLegal={() => undefined}
              />
            </div>
          </section>
        </div>

        {open === 'versions' && (
          <Versions
            open={state.open}
            own={own}
            onBack={(next) => {
              // Se vuelve a una versión anterior: lo que estaba a medio escribir ya no va
              saving.discard();
              onBack(next);
            }}
            onClose={() => setOpen(null)}
          />
        )}
        {open === 'add' && (
          <Dialog title={t.add} onClose={() => setOpen(null)}>
            <MySections
              sections={page.sections}
              sells={setup.sells}
              onPick={(one) => place(one, after)}
            />
            <ul className="grid gap-2">
              {missing.map((kind) => (
                <li key={kind}>
                  <button
                    type="button"
                    onClick={() => add(kind)}
                    className="border-line hover:bg-soft grid min-h-14 w-full rounded-xl border px-4 py-2 text-left"
                  >
                    <b>{texts.kinds[kind][0]}</b>
                    <span className="text-muted">{texts.kinds[kind][1]}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Dialog>
        )}
        {open === 'ready' && (
          <Ready
            owner={institution}
            page={page}
            stock={setup}
            onUse={(sections) => {
              setSections(sections);
              setChosen(sections[0]?.id ?? '');
              setOpen(null);
            }}
            onClose={() => setOpen(null)}
          />
        )}
        {open === 'keep' && section && (
          <KeepSection section={section} onClose={() => setOpen(null)} />
        )}
        {open === 'remove' && section && (
          <Confirm
            title={t.removeTitle(nameOf(section))}
            detail={t.removeDetail}
            action={t.removeYes}
            onClose={() => setOpen(null)}
            onConfirm={() => {
              const rest = page.sections.filter((s) => s.id !== section.id);
              setSections(rest);
              setChosen(rest[0]?.id ?? '');
              return Promise.resolve();
            }}
          />
        )}
      </section>
    </SavePageContext>
  );
}
