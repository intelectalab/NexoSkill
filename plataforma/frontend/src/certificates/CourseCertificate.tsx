import { Empty } from '../ui/Empty';
import { useContext, useState } from 'react';

import { day } from '../dates';
import { GradeInput } from '../grades/GradeInput';
import { asApiError } from '../http';
import { Tag } from '../participation/common';
import { useMay } from '../permissions';
import { TemplateContext, useSay } from '../template';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { More } from '../ui/More';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { SavePageContext, useSavePart } from '../ui/saving';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { Dialog } from '../ui/Dialog';
import { Tabs } from '../ui/Tabs';
import { BLANK, DesignEditor } from './Admin';
import {
  type Audience,
  certificates,
  type CertificateSettings as Settings,
  type CourseCertificates,
  type Delivery,
} from './api';
import { MissingList } from './MyCertificates';
import { Paper } from './Paper';
import { Revoke } from './Revoke';
import { texts } from './texts';

const t = texts.course;

/** La pestaña «Certificado» de un curso. */
export function CourseCertificate({ courseId }: { courseId: string }) {
  const say = useSay();
  const [data, error, setData] = useLoad(
    (signal) => certificates.course(courseId, signal),
    courseId,
  );
  const [revoking, setRevoking] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const edits = useMay('certificates.manage');

  return (
    <Loaded value={data} error={error}>
      {(shown) => (
        <div className="grid gap-8">
          {edits && <Several courseId={courseId} data={shown} onSaved={setData} />}
          {problem && <Notice>{problem}</Notice>}
          <section className="grid gap-3">
            <h2 className="text-2xl font-bold">{t.issued(shown.issued.length)}</h2>
            {shown.issued.length === 0 ? (
              <Empty>{t.noneIssued}</Empty>
            ) : (
              <ul className="sheet divide-line divide-y">
                {shown.issued.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 px-2 py-3">
                    <div className="min-w-0 flex-1 basis-60">
                      <Link to={`/certificado/${c.code}`} className="font-semibold break-words">
                        {c.student}
                      </Link>
                      <p className="text-muted text-[0.9375rem]">
                        {shown.gives.length > 1 && `${nameOf(shown, c.setting)} · `}
                        {day(c.issued_at)}
                        {c.grade !== null && ` · ${c.grade}`} · {c.code}
                      </p>
                      {c.reason && (
                        <p className="text-[0.9375rem] break-words">
                          {texts.mine.reason(c.reason)}
                        </p>
                      )}
                    </div>
                    {c.state !== 'VALID' && <Tag warn>{texts.states[c.state]}</Tag>}
                    {edits && c.state !== 'REVOKED' && (
                      <Button
                        look="plain"
                        aria-label={t.revokeTitle(c.student)}
                        onClick={() => setRevoking({ id: c.id, name: c.student })}
                      >
                        {t.revoke}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {shown.gives
            .filter((g) => g.is_enabled && !finishes(g))
            .map((g) => (
              <ToGive
                key={g.id}
                courseId={courseId}
                setting={g}
                waiting={shown.waiting.filter((w) => w.setting === g.id)}
                edits={edits}
                onGiven={setData}
              />
            ))}
          {shown.gives.some((g) => g.is_enabled && finishes(g)) && (
            <section className="grid gap-3">
              <h2 className="text-2xl font-bold">{say(t.waiting(byFinishing(shown).length))}</h2>
              {byFinishing(shown).length === 0 ? (
                <Empty>{t.noneWaiting}</Empty>
              ) : (
                <ul className="sheet divide-line divide-y">
                  {byFinishing(shown).map((w) => {
                    const last = shown.issued.find(
                      (c) =>
                        c.student_id === w.student_id && (c.setting ?? w.setting) === w.setting,
                    );
                    return (
                      <li
                        key={`${w.student_id}${w.setting ?? ''}`}
                        className="flex flex-wrap items-center gap-3 px-2 py-3"
                      >
                        <div className="min-w-0 flex-1 basis-60">
                          <p className="font-semibold break-words">{w.name}</p>
                          {shown.gives.length > 1 && (
                            <p className="text-muted">{nameOf(shown, w.setting)}</p>
                          )}
                          {w.revoked && <p className="text-warn">{t.revokedBefore}</p>}
                          {w.missing.length > 0 ? (
                            <MissingList missing={w.missing} />
                          ) : (
                            <p className="text-ok">{t.readyAgain}</p>
                          )}
                        </div>
                        {edits && w.revoked && last && w.missing.length === 0 && (
                          <Button
                            disabled={busy}
                            onClick={() => {
                              setProblem(null);
                              setBusy(true);
                              certificates
                                .reissue(last.id)
                                .then(setData, (e: unknown) => setProblem(asApiError(e).message))
                                .finally(() => setBusy(false));
                            }}
                          >
                            {t.reissue}
                            <span className="sr-only">: {w.name}</span>
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
          {revoking && (
            <Revoke
              {...revoking}
              onDone={(next) => {
                setData(next);
                setRevoking(null);
              }}
              onClose={() => setRevoking(null)}
            />
          )}
        </div>
      )}
    </Loaded>
  );
}

const finishes = (g: Settings) => (g.delivery ?? 'FINISH') === 'FINISH';
/** A quienes les falta algo del curso para recibirlo. */
const byFinishing = (data: CourseCertificates) =>
  data.waiting.filter((w) => {
    const setting = data.gives.find((g) => g.id === w.setting);
    return !setting || finishes(setting);
  });

/** Uno que no espera a que terminen: a quién le falta, y darlo a una persona o a todas. */
function ToGive({
  courseId,
  setting,
  waiting,
  edits,
  onGiven,
}: {
  courseId: string;
  setting: Settings;
  waiting: CourseCertificates['waiting'];
  edits: boolean;
  onGiven: (next: CourseCertificates) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ready = waiting.filter((w) => !w.missing.some((m) => m.kind === 'PAYMENT'));
  const give = (people: string[]) => certificates.give(courseId, setting.id, people).then(onGiven);
  if (waiting.length === 0) return null;
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="min-w-0 text-2xl font-bold break-words">
          {t.toGive(setting.name, waiting.length)}
        </h2>
        {edits && ready.length > 1 && (
          <Button onClick={() => setAsking(true)}>{t.giveAll(ready.length)}</Button>
        )}
      </div>
      {problem && <Notice>{problem}</Notice>}
      <ul className="sheet divide-line divide-y">
        {waiting.map((w) => (
          <li key={w.student_id} className="flex flex-wrap items-center gap-3 px-2 py-3">
            <div className="min-w-0 flex-1 basis-60">
              <p className="font-semibold break-words">{w.name}</p>
              {w.revoked && <p className="text-warn">{t.revokedBefore}</p>}
              <MissingList missing={w.missing} />
            </div>
            {edits && ready.includes(w) && (
              <Button
                look="plain"
                disabled={busy}
                aria-label={t.giveTo(w.name)}
                onClick={() => {
                  setProblem(null);
                  setBusy(true);
                  give([w.student_id])
                    .catch((e: unknown) => setProblem(asApiError(e).message))
                    .finally(() => setBusy(false));
                }}
              >
                {t.give}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {asking && (
        <Confirm
          title={t.giveAllTitle(ready.length)}
          detail={t.giveAllDetail}
          action={t.give}
          onConfirm={() => give(ready.map((w) => w.student_id))}
          onClose={() => setAsking(false)}
        />
      )}
    </section>
  );
}

const nameOf = (data: CourseCertificates, id: string | null | undefined) =>
  data.gives.find((g) => g.id === id)?.name ?? data.gives[0]?.name ?? '';

/** Solo lo que se decide: qué diseño da, a quién y por cuánto tiempo. Con `onChoose`, además cuál muestra una actividad. */
export function CertificateSettings({
  courseId,
  chosen,
  onChoose,
}: {
  courseId: string;
  chosen?: string | null;
  onChoose?: (id: string | null) => void;
}) {
  const [data, error, setData] = useLoad(
    (signal) => certificates.course(courseId, signal),
    courseId,
  );
  return (
    <Loaded value={data} error={error}>
      {(shown) => (
        <Several
          courseId={courseId}
          data={shown}
          onSaved={setData}
          chosen={chosen}
          onChoose={onChoose}
        />
      )}
    </Loaded>
  );
}

const NEW = 'nuevo';

/** Lo que se escribe de un certificado. */
interface Fields {
  name: string;
  template_id: string;
  needs_pass: boolean;
  pass_grade: string;
  hours: string;
  valid_months: string;
  signer_name: string;
  signer_role: string;
  audience: Audience;
  group_id: string;
  delivery: Delivery;
  give_on: string;
}

/** Uno, y al lado los demás que da el curso: «Participación» a quien termina y «Aprobación» a quien aprueba. */
function Several({
  courseId,
  data,
  onSaved,
  chosen,
  onChoose,
}: {
  courseId: string;
  data: CourseCertificates;
  onSaved: (next: CourseCertificates) => void;
  chosen?: string | null | undefined;
  onChoose?: ((id: string | null) => void) | undefined;
}) {
  const [at, setAt] = useState(chosen ?? data.gives[0]?.id ?? NEW);
  const current = data.gives.find((g) => g.id === at) ?? null;
  const pick = (id: string) => {
    setAt(id);
    onChoose?.(id === NEW ? null : id);
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {data.gives.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {(data.gives.length > 1 || at === NEW) && (
            <Tabs
              label={onChoose ? t.shows : t.which}
              names={Object.fromEntries([
                ...data.gives.map((g) => [g.id, g.name]),
                ...(at === NEW ? [[NEW, t.other]] : []),
              ])}
              now={at}
              onPick={pick}
            />
          )}
          {at !== NEW && data.gives.length < 6 && (
            <Button look="plain" onClick={() => pick(NEW)}>
              {t.addOther}
            </Button>
          )}
        </div>
      )}
      <Form
        key={at}
        courseId={courseId}
        data={data}
        current={current}
        nested={onChoose !== undefined}
        onSaved={(next, made) => {
          onSaved(next);
          if (made) pick(made);
        }}
        onDropped={(next) => {
          onSaved(next);
          pick(next.gives[0]?.id ?? NEW);
        }}
      />
    </div>
  );
}

function Form({
  courseId,
  data,
  current,
  nested,
  onSaved,
  onDropped,
}: {
  courseId: string;
  data: CourseCertificates;
  /** Null: otro más. */
  current: Settings | null;
  /** Va dentro del formulario de una actividad: ahí no se arman plantillas. */
  nested: boolean;
  /** `made`: el que se acaba de crear. */
  onSaved: (next: CourseCertificates, made: string | null) => void;
  onDropped: (next: CourseCertificates) => void;
}) {
  const s: Omit<Settings, 'id' | 'given'> = current ?? {
    name: data.gives.length === 0 ? t.first : '',
    is_enabled: data.gives.length > 0,
    needs_pass: data.gives.length === 0,
    pass_grade: null,
    hours: null,
    valid_months: null,
    signer_name: null,
    signer_role: null,
    template_id: data.gives.length > 0 ? (data.templates[0]?.id ?? null) : null,
  };
  const [drawing, setDrawing] = useState(false);
  const edits = useMay('courses.edit');
  const say = useSay();
  const { place } = useContext(TemplateContext);
  const [today] = useState(() => new Date().toISOString());
  const page = useContext(SavePageContext);
  const part = `certificate:${current?.id ?? NEW}`;
  const [values, setValues] = useState<Fields>({
    name: s.name,
    template_id: s.is_enabled || s.problem ? (s.template_id ?? data.templates[0]?.id ?? '') : '',
    needs_pass: s.needs_pass,
    pass_grade: s.pass_grade ?? '',
    hours: String(s.hours ?? ''),
    valid_months: String(s.valid_months ?? ''),
    signer_name: s.signer_name ?? '',
    signer_role: s.signer_role ?? '',
    audience: s.audience ?? ('ALL' as Audience),
    group_id: s.problem === 'GROUP' ? '' : (s.group_id ?? ''),
    delivery: s.delivery ?? ('FINISH' as Delivery),
    give_on: s.problem === 'DATE' ? '' : (s.give_on ?? ''),
    ...page?.peek<Fields>(part),
  });
  const [saved, setSaved] = useState(false);
  const [dropping, setDropping] = useState<string | null>(null);
  const store = async (all: Fields) => {
    const next = await certificates.save(courseId, current?.id ?? null, {
      ...all,
      is_enabled: data.templates.some((d) => d.id === all.template_id),
    });
    setSaved(true);
    const made = next.gives.find((g) => !data.gives.some((old) => old.id === g.id));
    onSaved(next, current === null ? (made?.id ?? null) : null);
  };
  // En los ajustes del curso se guarda con el botón de toda la pantalla
  const whole = useSavePart<Fields>(page, part, (all) => store(all as Fields), { together: true });
  const set = (change: Partial<typeof values>) => {
    setValues({ ...values, ...change });
    // Van todos: en otra pestaña este formulario puede no estar a la vista al guardar
    whole.change({ ...values, ...change });
    setSaved(false);
  };
  const design = data.templates.find((d) => d.id === values.template_id);
  const groups = Object.fromEntries((data.groups ?? []).map((g) => [g.id, g.name]));
  const staff = values.audience === 'STAFF';
  const atEnd = values.delivery === 'FINISH';
  // Solo hace falta decir cuál va antes si otra sección ya tiene el suyo
  const behind =
    current !== null &&
    current.audience === 'GROUP' &&
    data.gives
      .slice(0, data.gives.indexOf(current))
      .some((g) => g.audience === 'GROUP' && g.group_id !== current.group_id);
  const hours = Number(values.hours) || (design?.hours ?? null);
  const send = useSubmit(() => store(values));
  const form = { ...send, fields: { ...send.fields, ...whole.fields } };
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="grid gap-5">
        {form.message && <Notice>{form.message}</Notice>}
        {dropping && <Notice>{dropping}</Notice>}
        {current?.problem && !saved && <Notice>{t.problems[current.problem]}</Notice>}
        {(data.gives.length > 1 || (current === null && data.gives.length > 0)) && (
          <Field
            label={t.name}
            hint={t.nameHint}
            maxLength={60}
            value={values.name}
            onChange={(e) => set({ name: e.target.value })}
            error={form.fields.name}
          />
        )}
        <div className="grid gap-1">
          <Select
            label={atEnd ? t.gives : t.givesOther}
            options={{
              '': say(t.nothing),
              ...Object.fromEntries(
                data.templates.map((d) => [
                  d.id,
                  d.own ? t.ownTemplate(d.name) : t.template(d.name),
                ]),
              ),
            }}
            value={values.template_id}
            onChange={(e) => set({ template_id: e.target.value })}
            error={form.fields.template_id}
          />
          <p className="text-muted">
            {say(atEnd ? t.enableHint : values.delivery === 'DATE' ? t.dateHint : t.handHint)}
          </p>
          {!nested && edits && (
            <Button look="plain" className="justify-self-start" onClick={() => setDrawing(true)}>
              {design?.own ? t.editTemplate : t.newTemplate}
            </Button>
          )}
        </div>
        {design && (
          <>
            <More
              used={
                current === null
                  ? data.gives.length > 0
                  : data.gives.length > 1 || (s.audience ?? 'ALL') !== 'ALL' || !finishes(current)
              }
              wrong={['audience', 'group_id', 'delivery', 'give_on'].some((f) => f in form.fields)}
            >
              <Select
                label={t.who}
                options={{
                  ...(values.audience === 'GROUP' &&
                    !(values.group_id in groups) && { '': t.pickSection }),
                  ...Object.fromEntries(
                    Object.entries(t.whoAre).map(([key, name]) => [key, say(name)]),
                  ),
                  ...((data.groups ?? []).length > 0 && { [t.sections]: groups }),
                }}
                value={values.audience === 'GROUP' ? values.group_id : values.audience}
                onChange={(e) => {
                  const who = e.target.value;
                  const kind = who in t.whoAre ? (who as Audience) : 'GROUP';
                  set({
                    audience: kind,
                    group_id: kind === 'GROUP' ? who : '',
                    ...(kind === 'STAFF' && atEnd && { delivery: 'HAND' as const }),
                  });
                }}
                hint={
                  values.audience !== 'ALL' || data.gives.length > 1 ? say(t.whoHint) : undefined
                }
                error={form.fields.audience ?? form.fields.group_id}
              />
              <Select
                label={t.when}
                options={
                  staff
                    ? { DATE: t.whens.DATE, HAND: t.whens.HAND }
                    : (t.whens as Record<string, string>)
                }
                value={values.delivery}
                onChange={(e) => set({ delivery: e.target.value as Delivery })}
                hint={staff ? say(t.whenStaff) : undefined}
                error={form.fields.delivery}
              />
              {values.delivery === 'DATE' && (
                <Field
                  label={t.on}
                  type="date"
                  value={values.give_on}
                  onChange={(e) => set({ give_on: e.target.value })}
                  error={form.fields.give_on}
                />
              )}
              {!atEnd && <p className="text-muted">{t.words}</p>}
              {behind && (
                <div>
                  <Button
                    look="plain"
                    onClick={() =>
                      void certificates.putFirst(courseId, current.id).then(
                        (next) => onSaved(next, null),
                        (e: unknown) => setDropping(asApiError(e).message),
                      )
                    }
                  >
                    {t.putFirst}
                  </Button>
                  <p className="text-muted">{t.putFirstHint}</p>
                </div>
              )}
            </More>
            {!atEnd ? null : data.pass === null ? (
              <p className="text-muted">{t.noGrades}</p>
            ) : (
              <div>
                <Check
                  checked={values.needs_pass}
                  onChange={(e) => set({ needs_pass: e.target.checked })}
                >
                  {t.pass}
                </Check>
                <p className="text-muted">{t.passHint}</p>
                {values.needs_pass && (
                  <div className="mt-3 grid gap-1">
                    <GradeInput
                      label={t.passGrade}
                      scale={data.scale}
                      value={values.pass_grade}
                      onChange={(pass_grade) => set({ pass_grade })}
                      error={form.fields.pass_grade}
                    />
                    <p className="text-muted">{t.passEmpty(data.pass)}</p>
                  </div>
                )}
              </div>
            )}
            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                label={t.hours}
                hint={design.hours === null ? t.optional : t.fromTemplate(String(design.hours))}
                inputMode="numeric"
                value={values.hours}
                onChange={(e) => set({ hours: e.target.value })}
                error={form.fields.hours}
              />
              <Field
                label={t.months}
                hint={t.monthsHint}
                inputMode="numeric"
                value={values.valid_months}
                onChange={(e) => set({ valid_months: e.target.value })}
                error={form.fields.valid_months}
              />
              <Field
                label={t.signer}
                hint={design.signer_name === null ? t.optional : t.fromTemplate(design.signer_name)}
                maxLength={120}
                value={values.signer_name}
                onChange={(e) => set({ signer_name: e.target.value })}
                error={form.fields.signer_name}
              />
              <Field
                label={t.role}
                maxLength={120}
                value={values.signer_role}
                onChange={(e) => set({ signer_role: e.target.value })}
                error={form.fields.signer_role}
              />
            </div>
            <p className="text-muted">{t.note}</p>
          </>
        )}
        <div className="flex flex-wrap items-center gap-4">
          {!whole.inPage && (
            <Button disabled={form.busy} onClick={form.run}>
              {nested ? t.saveNested : t.save}
            </Button>
          )}
          {current && data.gives.length > 1 && current.given === 0 && (
            <Button
              look="plain"
              onClick={() =>
                void certificates.drop(courseId, current.id).then(
                  (next) => {
                    whole.forget();
                    onDropped(next);
                  },
                  (e: unknown) => setDropping(asApiError(e).message),
                )
              }
            >
              {t.drop}
            </Button>
          )}
          <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
            {saved &&
              (!design
                ? t.savedOff
                : atEnd
                  ? t.saved
                  : values.delivery === 'DATE'
                    ? t.savedDate(values.give_on)
                    : t.savedHand)}
          </p>
        </div>
      </div>
      {design && (
        <div className="shadow-lg">
          <Paper
            sample
            logo={place?.logo ?? null}
            paper={{
              heading: design.title,
              body: design.body,
              color: design.color,
              layout: design.layout ?? null,
              institution: place?.name ?? '',
              student: say(texts.admin.sample.student),
              title: data.title,
              grade: null,
              hours,
              issued_at: today,
              expires_at: null,
              signer: values.signer_name.trim()
                ? { name: values.signer_name, role: values.signer_role || null }
                : design.signer_name
                  ? { name: design.signer_name, role: design.signer_role }
                  : null,
              code: 'ABCD-EFGH-JKMN',
              qr: null,
            }}
          />
        </div>
      )}
      {drawing && (
        <Dialog
          title={design?.own ? t.editTemplate : t.newTemplate}
          size="full"
          onClose={() => setDrawing(false)}
        >
          <DesignEditor
            course={courseId}
            design={design?.own ? design : null}
            start={design ?? data.templates[0] ?? BLANK}
            removable={design?.own === true && design.courses.length === 0}
            said={null}
            onSaved={(templates, id) => {
              onSaved({ ...data, templates }, null);
              set({ template_id: id ?? '' });
              setDrawing(false);
            }}
          />
        </Dialog>
      )}
    </div>
  );
}
