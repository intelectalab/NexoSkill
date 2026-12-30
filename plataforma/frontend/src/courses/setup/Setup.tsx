import { type ReactNode, useEffect, useState } from 'react';

import { CertificateSettings } from '../../certificates/CourseCertificate';
import { Weights } from '../../grades/Weights';
import { useMay } from '../../permissions';
import { inputOf } from '../../sales/amounts';
import { type CourseOffer, eachPart, money, sales } from '../../sales/api';
import { texts as moduleTexts } from '../../sales/moduleTexts';
import { useFeature, useSay } from '../../template';
import { levelOfStudents } from '../../theme/level';
import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Notice } from '../../ui/Notice';
import { useAutosave } from '../../ui/useAutosave';
import { useLoad } from '../../ui/useLoad';
import { useSubmit } from '../../ui/useSubmit';
import { courses, type Draft } from '../api';
import { CourseCard } from '../CourseCard';
import { factsOf } from '../facts';
import { Basic } from './Basic';
import { Dates } from './Dates';
import { Entry } from './Entry';
import { Part } from './Part';
import { Publish } from './Publish';
import { Sale } from './Sale';
import { Study } from './Study';
import { sumOf } from './sums';
import { checks } from './checks';
import { texts } from './texts';
import { toInput, type Values, valuesOf } from './values';

type Step = keyof typeof texts.names;
const placeOf = (step: Step) => `ajustes-${step}`;

/** Los «Ajustes» de un curso, en una sola página: cada parte dice lo que tiene puesto y se abre para cambiarla. */
export function Setup({
  course,
  onSaved,
  onPublished,
}: {
  course: Draft;
  onSaved: (next: Draft) => void;
  onPublished: () => void;
}) {
  const say = useSay();
  const [open, setOpen] = useState<Step[]>(['basic']);
  const [seen, setSeen] = useState<Step[]>(['basic']);
  /** Se pidió desde otra parte: se abre y se va hasta ella. */
  const [wanted, setWanted] = useState<Step | null>(null);
  useEffect(() => {
    if (wanted) document.getElementById(placeOf(wanted))?.scrollIntoView({ block: 'start' });
  }, [wanted]);
  const [v, setV] = useState(() => valuesOf(course));
  const auto = useAutosave<Values>(async (change) =>
    onSaved(await courses.settings(course.id, toInput(change))),
  );
  const set = (change: Partial<Values>) => {
    setV({ ...v, ...change });
    auto.change(change);
  };

  const sells = useFeature('sales');
  const prices = useMay('sales.manage') && sells;
  const [offer, , setOffer] = useLoad<CourseOffer | null>(
    (signal) => (prices ? sales.offer(course.id, signal) : Promise.resolve(null)),
    course.id,
  );
  const byModules = offer?.mode === 'MODULES' && offer.listed;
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
    void auto.flush();
    setWanted(null);
    show(open.includes(key) ? open.filter((k) => k !== key) : [...open, key]);
  };
  const whole = steps.every((key) => open.includes(key));
  const props = { course, v, set, fields: auto.fields, onSaved };
  const pages: Record<Step, () => ReactNode> = {
    basic: () => <Basic {...props} categories={known ? (known.categories ?? []) : null} />,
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
          onChange={setOffer}
        />
      ),
    entry: () => <Entry {...props} onSale={offer && offer.listed && offer.price !== null} />,
    grades: () => (
      <>
        <p className="text-muted">{texts.grades.note}</p>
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
            {offer && byModules && <PaidCertificate offer={offer} onChange={setOffer} />}
            <CertificateSettings courseId={course.id} />
          </section>
        )}
      </>
    ),
    publish: () => (
      <Publish
        course={course}
        offer={offer}
        before={auto.flush}
        onSaved={onSaved}
        onDone={onPublished}
      />
    ),
  };
  // La misma cuenta que muestra «Revisar y publicar», para decirlo ya en la barra
  const left = checks(course, offer).filter(([ready]) => !ready).length;
  const onSale = offer?.listed ? offer.price : null;
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="grid min-w-0 gap-3">
        <div className="bg-page sticky top-15 z-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-1">
          <span className="flex flex-wrap items-center gap-3">
            <span
              role="status"
              className={auto.state === 'failed' ? 'text-bad font-semibold' : 'text-muted'}
            >
              {auto.state === 'failed'
                ? `${texts.states.failed}: ${auto.message ?? ''}`
                : texts.states[auto.state] || texts.autosave}
            </span>
            {auto.state === 'failed' && (
              <Button look="plain" onClick={() => void auto.flush()}>
                {texts.retry}
              </Button>
            )}
          </span>
          <button
            type="button"
            onClick={() => show(whole ? [] : steps)}
            className="text-brand-ink min-h-11 font-semibold"
          >
            {whole ? texts.closeAll : texts.openAll}
          </button>
          {/* Publicar es lo que se viene a hacer: va arriba, no al final de la última parte */}
          {steps.includes('publish') && (
            <Button
              look={left === 0 ? 'main' : 'plain'}
              onClick={() => {
                show([...new Set([...open, 'publish'])] as typeof open);
                document.getElementById(placeOf('publish'))?.scrollIntoView({ block: 'start' });
              }}
            >
              {left === 0 ? texts.names.publish : texts.leftToDo(left)}
            </Button>
          )}
        </div>
        <div className="border-line bg-surface divide-line divide-y overflow-clip rounded-2xl border">
          {steps.map((key) => (
            <Part
              key={key}
              id={placeOf(key)}
              name={texts.names[key]}
              sum={say(sumOf[key]({ course, v, offer, weighs: weighs && !kids, certificates }))}
              open={open.includes(key)}
              onToggle={() => toggle(key)}
            >
              {/* Lo que ya se abrió sigue montado: lo que tiene su propio botón no se pierde al cerrarlo */}
              {seen.includes(key) && pages[key]()}
            </Part>
          ))}
        </div>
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
              {byModules && offer.modules
                ? moduleTexts.from(money(startOf(offer.modules)))
                : money(onSale)}
            </b>
            {byModules && (
              <span className="text-muted block text-[0.9375rem]">{moduleTexts.toStart}</span>
            )}
            {!byModules && (offer?.parts ?? 1) > 1 && (
              <span className="text-muted block text-[0.9375rem]">
                {texts.sale.each(offer?.parts ?? 1, money(eachPart(onSale, offer?.parts ?? 1)[0]))}
              </span>
            )}
          </p>
        )}
      </aside>
    </div>
  );
}

/** Lo que se paga el primer día. */
const startOf = ({ calendar }: NonNullable<CourseOffer['modules']>) =>
  calendar
    .filter((p) => p.due_on === calendar[0]?.due_on)
    .reduce((sum, p) => sum + Number(p.amount), 0)
    .toFixed(2);

/** Con la venta por módulos, el certificado puede esperar a que se completen los pagos. */
function PaidCertificate({
  offer,
  onChange,
}: {
  offer: CourseOffer;
  onChange: (offer: CourseOffer) => void;
}) {
  const t = moduleTexts.setup;
  const [on, setOn] = useState(offer.modules?.paid_certificate ?? false);
  const save = useSubmit(async () => {
    const terms = inputOf(offer);
    if (terms) onChange(await sales.modules(offer.id, { ...terms, paid_certificate: !on }));
    setOn(!on);
  });
  return (
    <div className="grid gap-1">
      {save.message && <Notice>{save.message}</Notice>}
      <Check checked={on} disabled={save.busy} onChange={save.run}>
        {t.certificate}
      </Check>
      <p className="text-muted">{t.certificateHint}</p>
    </div>
  );
}
