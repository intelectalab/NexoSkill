import { Empty } from '../ui/Empty';
import { LayoutTemplate } from 'lucide-react';
import { useContext, useDeferredValue, useMemo, useState } from 'react';

import { PageTitle } from '../ui/PageTitle';
import { day } from '../dates';
import { ApiError } from '../http';
import { ColorField } from '../institution/ColorField';
import { Tag } from '../participation/common';
import type { Draft } from '../questions/board/draft';
import { Editor as BoardEditor } from '../questions/board/Editor';
import { toDraft, toScene } from '../questions/board/lookOnly';
import { Fields } from '../questions/board/Stage';
import { TemplateContext, useSay } from '../template';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { More } from '../ui/More';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { certificates, type Design, type DesignInput, type PublicCertificate } from './api';
import { paperTemplates, valuesOf } from './layout';
import { Paper, type PaperText } from './Paper';
import { Revoke } from './Revoke';
import { texts } from './texts';

const t = texts.admin;
const NEW = 'new';

/** Los diseños de la institución y todos los certificados que dio. */
export function Admin() {
  const { visiting = false } = useContext(TemplateContext);
  const [designs, error, setDesigns] = useLoad((signal) => certificates.designs(signal), 'designs');
  const [chosen, setChosen] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  return (
    <section className="grid gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle>{t.title}</PageTitle>
        <Button look="plain" onClick={() => setChecking(true)}>
          {t.check}
        </Button>
      </header>
      <Loaded value={designs} error={error}>
        {(all) => {
          const at = chosen === NEW ? null : (all.find((d) => d.id === chosen) ?? all[0] ?? null);
          return (
            <>
              <div role="group" aria-label={t.designs} className="flex flex-wrap gap-2">
                {all.map((d) => (
                  <Pill
                    key={d.id}
                    on={at?.id === d.id}
                    onClick={() => {
                      setChosen(d.id);
                      setSaid(null);
                    }}
                  >
                    {d.name}
                  </Pill>
                ))}
                <Pill
                  on={at === null}
                  onClick={() => {
                    setChosen(NEW);
                    setSaid(null);
                  }}
                >
                  {t.another}
                </Pill>
              </div>
              <DesignEditor
                key={at?.id ?? NEW}
                design={at}
                // La nueva parte de la principal: casi siempre cambia poco
                start={at ?? { ...(all[0] ?? BLANK), name: '' }}
                removable={at !== null && at.id !== all[0]?.id && at.courses.length === 0}
                said={said}
                onSaved={(next, id) => {
                  setDesigns(next);
                  setChosen(id);
                  setSaid(id === null ? null : t.saved);
                }}
              />
            </>
          );
        }}
      </Loaded>
      {/* Quien ayuda a distancia no ve a quién se le dieron */}
      {!visiting && <Issued />}
      {checking && <CheckCode onClose={() => setChecking(false)} />}
    </section>
  );
}

export const BLANK: Omit<Design, 'id' | 'courses'> = {
  name: '',
  title: '',
  body: '',
  color: '#33415c',
  hours: null,
  signer_name: null,
  signer_role: null,
};

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className="border-line aria-pressed:bg-brand aria-pressed:text-on-brand aria-pressed:border-brand rounded-button min-h-11 max-w-full border-2 px-4 font-semibold break-words"
    >
      {children}
    </button>
  );
}

/** Una plantilla: su hoja, sus datos y su muestra. Con `course`, es solo de ese curso. */
export function DesignEditor({
  course,
  design,
  start,
  removable,
  said,
  onSaved,
}: {
  course?: string;
  design: Design | null;
  start: Omit<Design, 'id' | 'courses'>;
  removable: boolean;
  said: string | null;
  onSaved: (next: Design[], id: string | null) => void;
}) {
  const say = useSay();
  const { place } = useContext(TemplateContext);
  const [today] = useState(() => new Date().toISOString());
  const [removing, setRemoving] = useState(false);
  const [touched, setTouched] = useState(false);
  /** La hoja libre. Null: el diseño de siempre. Al volver a la de siempre se recuerda, por si se arrepiente. */
  const [free, setFree] = useState<Draft | null>(() =>
    start.layout ? toDraft(start.layout) : null,
  );
  const [before, setBefore] = useState<Draft | null>(null);
  const [values, setValues] = useState<Omit<DesignInput, 'layout'>>({
    name: start.name,
    title: start.title,
    body: start.body,
    color: start.color,
    hours: String(start.hours ?? ''),
    signer_name: start.signer_name ?? '',
    signer_role: start.signer_role ?? '',
  });
  const set = (change: Partial<Omit<DesignInput, 'layout'>>) => {
    setValues({ ...values, ...change });
    setTouched(true);
  };
  const form = useSubmit(async () => {
    const body = { ...values, layout: free && toScene(free) };
    const saved = await (course === undefined
      ? certificates.saveDesign(design?.id ?? null, body)
      : certificates.saveOwn(course, design?.id ?? null, body));
    setTouched(false);
    onSaved(saved.data, saved.id);
  });
  const text = (key: 'name' | 'title' | 'body' | 'signer_name' | 'signer_role', max: number) => ({
    label: t.fields[key],
    value: values[key],
    maxLength: max,
    error: form.fields[key],
    onChange: (e: { target: { value: string } }) => set({ [key]: e.target.value }),
  });
  const hours = Number(values.hours);
  const logo = place?.logo ?? null;
  const paper: PaperText = {
    heading: values.title || ' ',
    body: values.body || ' ',
    color: values.color,
    institution: place?.name ?? '',
    student: say(t.sample.student),
    title: say(t.sample.course),
    grade: null,
    hours: Number.isInteger(hours) && hours > 0 ? hours : null,
    issued_at: today,
    expires_at: null,
    signer: values.signer_name.trim()
      ? { name: values.signer_name, role: values.signer_role || null }
      : null,
    code: 'ABCD-EFGH-JKMN',
    qr: null,
  };
  const shown = valuesOf(paper, logo);
  const write = (key: 'title' | 'body' | 'signer_name' | 'signer_role') => (text: string) =>
    set({ [key]: text });
  const papers = useMemo(() => paperTemplates(values.color), [values.color]);
  const change = (next: Draft | null) => {
    setFree(next);
    setTouched(true);
  };
  const layoutErrors = Object.fromEntries(
    Object.entries(form.fields)
      .filter(([name]) => name.startsWith('layout.'))
      .map(([name, message]) => [name.slice('layout.'.length), message]),
  );
  return (
    <form
      onSubmit={form.onSubmit}
      className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]"
      noValidate
    >
      {free && (
        <section aria-label={t.free.title} className="grid min-w-0 gap-3 lg:col-span-2">
          <Fields
            value={
              {
                ...shown,
                title: { ...shown.title, text: values.title, onWrite: write('title') },
                body: { ...shown.body, text: values.body, onWrite: write('body') },
                signer: { ...shown.signer, onWrite: write('signer_name') },
                role: { ...shown.role, onWrite: write('signer_role') },
              } as typeof shown
            }
          >
            <BoardEditor
              value={free}
              onChange={change}
              errors={layoutErrors}
              still={{ templates: papers, paper: true }}
            />
          </Fields>
          <p className="text-muted">{t.keeps}</p>
          <button
            type="button"
            onClick={() => {
              setBefore(free);
              change(null);
            }}
            className="text-brand-ink min-h-11 justify-self-start font-semibold underline"
          >
            {t.free.stop}
          </button>
        </section>
      )}
      {free === null && (
        <figure className="grid gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Button
              className="inline-flex items-center gap-2"
              onClick={() => change(before ?? papers[0]?.make() ?? null)}
            >
              <LayoutTemplate aria-hidden="true" className="size-5" /> {t.free.start}
            </Button>
            <p className="text-muted text-[0.9375rem]">{t.free.startHint}</p>
          </div>
          <div className="shadow-lg">
            <Paper sample logo={logo} paper={paper} />
          </div>
          <figcaption className="text-muted text-[0.9375rem]">{t.keeps}</figcaption>
        </figure>
      )}
      <div className="border-box-line bg-box grid gap-4 rounded-2xl border p-5">
        <h2 className="text-xl font-semibold">{free ? t.free.data : t.design}</h2>
        {form.message && <Notice>{form.message}</Notice>}
        <Field {...text('name', 60)} hint={t.nameHint} />
        <More
          wrong={['title', 'body', 'hours', 'color', 'signer_name', 'signer_role'].some(
            (name) => name in form.fields,
          )}
        >
          <Field {...text('title', 60)} />
          <Field {...text('body', 200)} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t.fields.hours}
              hint={texts.course.optional}
              inputMode="numeric"
              value={values.hours}
              error={form.fields.hours}
              onChange={(e) => set({ hours: e.target.value })}
            />
            <ColorField
              names={[t.fields.color]}
              value={values.color}
              error={form.fields.color}
              onChange={(color) => set({ color })}
            />
          </div>
          <Field {...text('signer_name', 120)} hint={texts.course.optional} />
          <Field {...text('signer_role', 120)} />
        </More>
        {free && !free.elements.some((e) => e.field === 'course') && (
          <p className="bg-warn-soft text-warn rounded-xl p-4">{t.noCourse}</p>
        )}
        {design && (
          <p className="text-muted">
            {say(design.courses.length === 0 ? t.unused : t.used(design.courses))}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={form.busy}>
            {design ? t.save : t.create}
          </Button>
          {removable && (
            <Button look="plain" onClick={() => setRemoving(true)}>
              {t.remove}
            </Button>
          )}
          <p role="status" className={said && !touched ? 'text-ok font-semibold' : 'sr-only'}>
            {!touched && said}
          </p>
        </div>
      </div>
      {removing && design && (
        <Confirm
          title={t.removeTitle(design.name)}
          detail={t.removeDetail}
          action={t.remove}
          onConfirm={async () =>
            onSaved(
              await (course === undefined
                ? certificates.removeDesign(design.id)
                : certificates.removeOwn(course, design.id)),
              null,
            )
          }
          onClose={() => setRemoving(false)}
        />
      )}
    </form>
  );
}

function Issued() {
  const say = useSay();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [revoking, setRevoking] = useState<{ id: string; name: string } | null>(null);
  const asked = useDeferredValue(search);
  const [shown, error] = useLoad(
    (signal) => certificates.issued(asked, page, signal),
    JSON.stringify([asked, page, version]),
  );
  const cell = 'border-line border-t py-3 pr-4 text-left align-middle';
  return (
    <section className="grid gap-4">
      <h2 className="text-2xl font-bold">{t.issued}</h2>
      <Loaded value={shown} error={error}>
        {({ data, meta }) =>
          meta.total === 0 && search === '' ? (
            <Empty>{say(t.none)}</Empty>
          ) : (
            <>
              <div className="max-w-md">
                <Field
                  label={say(t.search)}
                  type="search"
                  value={search}
                  maxLength={100}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <p role="status" className="text-muted">
                {t.count(meta.total)}
              </p>
              {data.length > 0 && (
                <div className="sheeted pt-3 max-md:py-2">
                  <table className="w-full max-md:block">
                    <thead className="max-md:sr-only">
                      <tr className="text-muted text-left text-[0.9375rem]">
                        {[t.columns.code, t.columns.person, t.columns.course, t.columns.date].map(
                          (name) => (
                            <th key={name} scope="col" className="pr-4 pb-2 font-medium">
                              {say(name)}
                            </th>
                          ),
                        )}
                        <th>
                          <span className="sr-only">{t.columns.state}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="max-md:grid">
                      {data.map((c) => (
                        <tr
                          key={c.id}
                          className="max-md:border-line max-md:grid max-md:justify-items-start max-md:border-t max-md:py-3 max-md:[&>*]:border-0 max-md:[&>*]:py-0.5"
                        >
                          <td className={`${cell} whitespace-nowrap tabular-nums`}>
                            <Link
                              to={`/certificado/${c.code}`}
                              className="text-brand-ink font-semibold underline"
                            >
                              {c.code}
                            </Link>
                          </td>
                          <th scope="row" className={`${cell} font-bold break-words`}>
                            {c.student}
                          </th>
                          <td className={`${cell} break-words`}>{c.title}</td>
                          <td className={`${cell} whitespace-nowrap`}>{day(c.issued_at)}</td>
                          <td className={`${cell} pr-0`}>
                            {c.state === 'REVOKED' ? (
                              <>
                                <Tag warn>{texts.states.REVOKED}</Tag>
                                {c.reason && (
                                  <span className="text-muted block text-[0.9375rem] break-words">
                                    {c.reason}
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="flex flex-wrap items-center gap-3">
                                <Button
                                  look="plain"
                                  className="min-h-11 px-4"
                                  aria-label={texts.course.revokeTitle(c.student)}
                                  onClick={() => setRevoking({ id: c.id, name: c.student })}
                                >
                                  {texts.course.revoke}
                                </Button>
                                {c.state === 'EXPIRED' && <Tag>{texts.states.EXPIRED}</Tag>}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {meta.pages > 1 && (
                <nav aria-label={t.pages} className="flex flex-wrap items-center gap-3">
                  <Button look="plain" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                    {t.previous}
                  </Button>
                  <span>{t.page(page, meta.pages)}</span>
                  <Button
                    look="plain"
                    disabled={page >= meta.pages}
                    onClick={() => setPage(page + 1)}
                  >
                    {t.next}
                  </Button>
                </nav>
              )}
            </>
          )
        }
      </Loaded>
      {revoking && (
        <Revoke
          {...revoking}
          onDone={() => {
            setRevoking(null);
            setVersion((n) => n + 1);
          }}
          onClose={() => setRevoking(null)}
        />
      )}
    </section>
  );
}

function CheckCode({ onClose }: { onClose: () => void }) {
  const say = useSay();
  const [code, setCode] = useState('');
  const [found, setFound] = useState<PublicCertificate | null | undefined>(undefined);
  const form = useSubmit(async () => {
    // Se acepta también pegado sin guiones o con el enlace entero
    const letters = (code.toUpperCase().split('/').pop() ?? '').replace(/[^A-Z2-9]/g, '');
    if (letters.length !== 12) return setFound(null);
    const whole = letters.replace(/(.{4})(?=.)/g, '$1-');
    try {
      setFound(await certificates.verify(whole, new AbortController().signal));
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 404) throw e;
      setFound(null);
    }
  });
  return (
    <Dialog title={t.checkTitle} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        <p>{t.checkDetail}</p>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={texts.page.code}
          placeholder="ABCD-EFGH-JKMN"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setFound(undefined);
          }}
        />
        <div role="status">
          {found === null && <p className="text-bad font-semibold">{t.notFound}</p>}
          {found && (
            <div className="bg-soft grid gap-1 rounded-xl p-4">
              <p className={`font-semibold ${found.state === 'VALID' ? 'text-ok' : 'text-warn'}`}>
                {texts.verdict(found)}
              </p>
              <p className="break-words">
                {say(t.belongs(found.student, found.title, day(found.issued_at)))}
              </p>
              <Link
                to={`/certificado/${found.code}`}
                className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold"
              >
                {texts.mine.see}
              </Link>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy || code.trim() === ''}>
            {t.checkIt}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
