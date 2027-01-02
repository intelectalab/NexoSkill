import { Fragment, type ReactNode, useContext, useEffect, useRef, useState } from 'react';

import { CertificateSettings } from '../../certificates/CourseCertificate';
import { Weights } from '../../grades/Weights';
import { useMay } from '../../permissions';
import { inputOf } from '../../sales/amounts';
import { type CourseOffer, eachPart, money, sales } from '../../sales/api';
import { texts as moduleTexts } from '../../sales/moduleTexts';
import { useFeature, useSay } from '../../template';
import { asApiError } from '../../http';
import { levelOfStudents } from '../../theme/level';
import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Notice } from '../../ui/Notice';
import { SaveButton, SaveGuard } from '../../ui/SaveButton';
import { SavePageContext, useSavePage, useSavePart } from '../../ui/saving';
import { useLoad } from '../../ui/useLoad';
import { courses, type Draft } from '../api';
import { BringDialog } from '../BringDialog';
import { CourseCard } from '../CourseCard';
import { factsOf } from '../facts';
import { Basic } from './Basic';
import { useCode } from './code';
import { Dates } from './Dates';
import { Entry } from './Entry';
import { Missing } from './Missing';
import { Part } from './Part';
import { Sale, withDraft } from './Sale';
import { Study } from './Study';
import { sumOf } from './sums';
import { lacks } from './checks';
import { texts } from './texts';
import { toInput, type Values, valuesOf } from './values';

type Step = keyof typeof texts.names;
const placeOf = (step: Step) => `ajustes-${step}`;
/** Las partes que guardan aparte de los datos del curso, y en cuál se cambian. */
const PLACES: Record<string, Step> = {
  sale: 'sale',
  visible: 'basic',
  teachers: 'study',
  reminders: 'dates',
  weights: 'grades',
  paid: 'grades',
};
/** Dónde está cada dato del curso; los demás están en «Lo básico». */
const FIELDS: Record<string, Step> = {
  ...of('study', 'mode has_practice has_mocks has_ranking hours modules sequential openings gates'),
  ...of('dates', 'starts_on ends_on enroll_from enroll_until access_days after_end after_days'),
  ...of('entry', 'seats enroll_key self_enroll'),
};
function of(step: Step, names: string): Record<string, Step> {
  return Object.fromEntries(names.split(' ').map((name) => [name, step]));
}

/** Los «Ajustes» de un curso, en una sola página: cada parte dice lo que tiene puesto y se abre para cambiarla. */
export function Setup({ course, onSaved }: { course: Draft; onSaved: (next: Draft) => void }) {
  const say = useSay();
  const [open, setOpen] = useState<Step[]>(['basic']);
  const [seen, setSeen] = useState<Step[]>(['basic']);
  /** Se pidió desde otra parte: se abre y se va hasta ella. */
  const [wanted, setWanted] = useState<Step | null>(null);
  useEffect(() => {
    if (wanted) document.getElementById(placeOf(wanted))?.scrollIntoView({ block: 'start' });
  }, [wanted]);
  const [v, setV] = useState(() => valuesOf(course));
  // La clave de matrícula no se deja en el navegador
  const page = useSavePage(`curso:${course.id}`, ['enroll_key']);
  /** Un curso de antes sin código lo trae propuesto, hasta que alguien escriba otro. */
  const [coded, setCoded] = useState(false);
  const code = useCode(v.title, {
    except: course.id,
    written: course.short_name || coded ? v.short_name : null,
  });
  const main = useSavePart<Values>(page, 'course', async (change) => {
    const input = toInput(change);
    // Se guarda lo que se ve: también el código propuesto. Si justo lo tomó otro curso, lo demás se guarda igual
    const proposed = !code.own && code.value !== '' ? { short_name: code.value } : null;
    const saved = await courses
      .settings(course.id, { ...proposed, ...input })
      .catch((e: unknown) => {
        if (proposed && asApiError(e).fields.short_name) return courses.settings(course.id, input);
        throw e;
      });
    if (proposed) setV((now) => ({ ...now, short_name: saved.short_name ?? now.short_name }));
    onSaved(saved);
  });
  /** Al recuperar lo que quedó sin guardar, cada parte se dibuja otra vez con eso. */
  const [round, setRound] = useState(0);
  const [bringing, setBringing] = useState(false);
  const [brought, setBrought] = useState(false);
  const set = (change: Partial<Values>) => {
    setV({ ...v, ...change });
    if ('short_name' in change) setCoded(true);
    main.change(change, valuesOf(course));
  };

  const publishes = useMay('courses.publish');
  const sells = useFeature('sales');
  const prices = useMay('sales.manage') && sells;
  const [offer, , setOffer] = useLoad<CourseOffer | null>(
    (signal) => (prices ? sales.offer(course.id, signal) : Promise.resolve(null)),
    course.id,
  );
  /** Cómo quedaría la venta por módulos con lo que se está escribiendo. */
  const [preview, setPreview] = useState<CourseOffer | null>(null);
  const shown = preview ?? offer;
  const byModules = shown?.mode === 'MODULES' && shown.listed;
  /** Lo último que respondió el servidor, aunque la pantalla todavía no se dibuje con eso. */
  const offerNow = useRef(offer);
  useEffect(() => {
    offerNow.current = offer;
  });
  const keepOffer = (next: CourseOffer) => {
    offerNow.current = next;
    setOffer(next);
  };
  const [known] = useLoad((signal) => courses.cards('', signal), 'categorias');
  const weighs = useMay('grades.change');
  const certifies = useMay('certificates.manage');
  const certificates = useFeature('certificates') && certifies;
  const kids = (v.level || levelOfStudents()) === 'KINDER';

  const steps = (Object.keys(texts.names) as Step[]).filter(
    (key) =>
      (key !== 'sale' || prices) &&
      (key !== 'grades' || (v.mode !== 'MOCKS' && ((weighs && !kids) || certificates))),
  );
  const show = (next: Step[]) => {
    setOpen(next);
    setSeen([...new Set([...seen, ...next])]);
  };
  const toggle = (key: Step) => {
    setWanted(null);
    show(open.includes(key) ? open.filter((k) => k !== key) : [...open, key]);
  };
  const whole = steps.every((key) => open.includes(key));
  const props = { course, v, set, fields: main.fields, onSaved };
  const pages: Record<Step, () => ReactNode> = {
    basic: () => (
      <Basic {...props} code={code} categories={known ? (known.categories ?? []) : null} />
    ),
    study: () => (
      <Study
        {...props}
        byPay={offer?.may_modules ? byModules : null}
        onByPay={() => {
          show([...open, 'sale']);
          setWanted('sale');
        }}
      />
    ),
    dates: () => <Dates {...props} />,
    sale: () =>
      offer && (
        <Sale
          offer={offer}
          free={v.self_enroll}
          onFree={(self_enroll) => set({ self_enroll })}
          onChange={keepOffer}
          onPreview={setPreview}
          onModules={() => void courses.get(course.id).then(onSaved, () => undefined)}
        />
      ),
    entry: () => (
      <Entry
        {...props}
        onSale={shown && shown.listed && shown.price !== null}
        byModules={byModules}
      />
    ),
    grades: () => (
      <>
        {weighs && !kids && (
          <section className="grid gap-3">
            <h3 className="text-xl font-bold">{texts.grades.weights}</h3>
            <Weights
              courseId={course.id}
              onSaved={() => void courses.get(course.id).then(onSaved, () => undefined)}
            />
          </section>
        )}
        {certificates && (
          <section className="grid gap-3">
            <h3 className="text-xl font-bold">{texts.grades.certificate}</h3>
            {offer && byModules && (
              <PaidCertificate offer={offer} now={() => offerNow.current} onChange={keepOffer} />
            )}
            <CertificateSettings courseId={course.id} />
          </section>
        )}
      </>
    ),
    missing: () => (
      <Missing course={course} offer={offer} onPublish={hidden ? () => void publish() : null} />
    ),
  };
  // Lo mismo que lista «Lo que falta», para decirlo ya en la barra
  const left = lacks(course, offer);
  const openAlso = (more: Step[]) =>
    show([...new Set([...open, ...more.filter((key) => steps.includes(key))])]);
  const wrongSteps = () => [
    ...Object.keys(page.fields('course')).map(
      (field) => FIELDS[field.split('.')[0] ?? ''] ?? 'basic',
    ),
    ...page
      .wrongParts()
      .flatMap((name) => (name === 'course' ? [] : [PLACES[name] ?? ('grades' as const)])),
  ];
  /** Oculto, y quien mira puede mostrarlo. */
  const hidden = course.version === null && !course.archived && publishes;
  /** Lo mismo que encender «Visible» y guardar, en un toque: lo que estaba sin guardar se guarda antes. */
  const publish = async () => {
    page.change('visible', { on: true }, { on: false });
    if (await page.save()) return;
    const wrong = wrongSteps();
    openAlso(wrong);
    setWanted(wrong[0] ?? null);
  };
  const seeMissing = () => {
    show([...new Set<Step>([...open, 'missing'])]);
    document.getElementById(placeOf('missing'))?.scrollIntoView({ block: 'start' });
  };
  const onSale = shown?.listed ? shown.price : null;
  return (
    <SavePageContext value={page}>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="grid min-w-0 gap-3">
          <SaveGuard
            page={page}
            onRecover={(parts) => {
              setV({ ...v, ...parts.course });
              if (parts.course && 'short_name' in parts.course) setCoded(true);
              if (offer && parts.sale) setOffer(withDraft(offer, parts.sale));
              setRound(round + 1);
              openAlso(
                Object.entries(parts).flatMap(([name, values]) =>
                  name === 'course'
                    ? Object.keys(values).map((field) => FIELDS[field] ?? 'basic')
                    : [PLACES[name] ?? 'grades'],
                ),
              );
            }}
          />
          <div className="bg-page sticky top-15 z-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-1">
            <SaveButton page={page} onWrong={() => openAlso(wrongSteps())} />
            <button
              type="button"
              onClick={() => show(whole ? [] : steps)}
              className="text-brand-ink min-h-11 font-semibold"
            >
              {whole ? texts.closeAll : texts.openAll}
            </button>
            {/* Publicar es a lo que se viene: va arriba. Si falta algo, primero se ve qué; no impide nada */}
            {hidden && (
              <Button
                look={left.length === 0 ? 'main' : 'plain'}
                disabled={page.state === 'saving'}
                onClick={left.length === 0 ? () => void publish() : seeMissing}
              >
                {say(left.length === 0 ? texts.publish : texts.publishLeft(left.length))}
              </Button>
            )}
            {!hidden && left.length > 0 && (
              <button
                type="button"
                title={left.join(', ')}
                onClick={seeMissing}
                className="text-brand-ink min-h-11 font-semibold"
              >
                {texts.leftToDo(left.length)}
              </button>
            )}
          </div>
          <div className="border-line bg-surface divide-line divide-y overflow-clip rounded-2xl border">
            {steps.map((key) => (
              <Part
                key={key}
                id={placeOf(key)}
                name={texts.names[key]}
                sum={say(
                  sumOf[key]({ course, v, offer: shown, weighs: weighs && !kids, certificates }),
                )}
                open={open.includes(key)}
                onToggle={() => toggle(key)}
              >
                {/* Lo que ya se abrió sigue montado: lo que tiene su propio botón no se pierde al cerrarlo */}
                {seen.includes(key) && <Fragment key={round}>{pages[key]()}</Fragment>}
              </Part>
            ))}
            {/* El que es solo de simulacros no tiene módulos */}
            {v.mode !== 'MOCKS' && (
              <section className="hover:bg-soft relative grid min-h-14 items-center gap-x-6 px-5 py-2.5 sm:grid-cols-[14rem_minmax(0,1fr)]">
                <h2 className="text-lg font-bold">
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    onClick={() => {
                      setBrought(false);
                      setBringing(true);
                    }}
                    className="text-left after:absolute after:inset-0"
                  >
                    {say(texts.bring.name)}
                  </button>
                </h2>
                <p
                  role="status"
                  className={`text-[0.9375rem] ${brought ? 'text-ok font-semibold' : 'text-muted'}`}
                >
                  {brought ? texts.bring.done : texts.bring.about}
                </p>
              </section>
            )}
          </div>
          {bringing && (
            <BringDialog
              course={course}
              section={null}
              level={course.level ?? levelOfStudents()}
              onBrought={(next) => {
                onSaved(next);
                setBringing(false);
                setBrought(true);
              }}
              onClose={() => setBringing(false)}
            />
          )}
        </div>
        <aside
          aria-label={texts.preview}
          className="grid max-w-xs gap-3 xl:sticky xl:top-19 xl:max-w-none"
        >
          <h2 className="text-lg font-bold">{texts.preview}</h2>
          <CourseCard
            to={null}
            course={{
              id: course.id,
              title: v.title,
              category: v.category,
              cover: course.cover,
              drawing: v.drawing,
              world: v.world,
            }}
          >
            <span className="text-[0.9375rem]">
              {say(
                factsOf({
                  sections: course.sections.length,
                  hours: Number(v.hours),
                  mode: v.mode,
                  starts_on: v.starts_on,
                }),
              )}
            </span>
          </CourseCard>
          {onSale && (
            <p>
              <b>
                {byModules && shown.modules
                  ? moduleTexts.from(money(startOf(shown.modules)))
                  : money(onSale)}
              </b>
              {byModules && (
                <span className="text-muted block text-[0.9375rem]">{moduleTexts.toStart}</span>
              )}
              {!byModules && (shown?.parts ?? 1) > 1 && (
                <span className="text-muted block text-[0.9375rem]">
                  {texts.sale.each(
                    shown?.parts ?? 1,
                    money(eachPart(onSale, shown?.parts ?? 1)[0]),
                  )}
                </span>
              )}
            </p>
          )}
        </aside>
      </div>
    </SavePageContext>
  );
}

/** Lo que se paga el primer día. */
const startOf = ({ calendar, start }: NonNullable<CourseOffer['modules']>) =>
  start ??
  calendar
    .filter((p) => p.due_on === calendar[0]?.due_on)
    .reduce((sum, p) => sum + Number(p.amount), 0)
    .toFixed(2);

/** Con la venta por módulos, el certificado puede esperar a que se completen los pagos. */
function PaidCertificate({
  offer,
  now,
  onChange,
}: {
  offer: CourseOffer;
  /** Con lo que se acaba de guardar en «Venta y pagos». */
  now: () => CourseOffer | null;
  onChange: (offer: CourseOffer) => void;
}) {
  const t = moduleTexts.setup;
  const saved = offer.modules?.paid_certificate ?? false;
  const part = useSavePart<{ on: boolean }>(
    useContext(SavePageContext),
    'paid',
    async ({ on = false }) => {
      const terms = inputOf(now() ?? offer);
      if (terms) onChange(await sales.modules(offer.id, { ...terms, paid_certificate: on }));
    },
    { together: true, last: true },
  );
  return (
    <div className="grid gap-1">
      {part.fields.opens && <Notice>{part.fields.opens}</Notice>}
      <Check
        checked={part.pending.on ?? saved}
        onChange={(e) => part.change({ on: e.target.checked }, { on: saved })}
      >
        {t.certificate}
      </Check>
      <p className="text-muted">{t.certificateHint}</p>
    </div>
  );
}
