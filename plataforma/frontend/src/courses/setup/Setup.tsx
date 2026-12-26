import { type ReactNode, useState } from 'react';

import { CertificateSettings } from '../../certificates/CourseCertificate';
import { Weights } from '../../grades/Weights';
import { useMay } from '../../permissions';
import { eachPart, money, type Offer, sales } from '../../sales/api';
import { useFeature, useSay } from '../../template';
import { levelOfStudents } from '../../theme/level';
import { Button } from '../../ui/Button';
import { useAutosave } from '../../ui/useAutosave';
import { useLoad } from '../../ui/useLoad';
import { courses, type Draft } from '../api';
import { CourseCard } from '../CourseCard';
import { factsOf } from '../facts';
import { Basic } from './Basic';
import { Dates } from './Dates';
import { Entry } from './Entry';
import { Frame, type Step } from './Frame';
import { Publish } from './Publish';
import { Sale } from './Sale';
import { Study } from './Study';
import { texts } from './texts';
import { toInput, type Values, valuesOf } from './values';

/** Los siete pasos de un curso. Son los mismos al crearlo y, después, en sus «Ajustes». */
export function Setup({
  course,
  onSaved,
  onPublished,
  onLeave,
}: {
  course: Draft;
  onSaved: (next: Draft) => void;
  onPublished: () => void;
  onLeave: () => void;
}) {
  const say = useSay();
  const [step, setStep] = useState<Step>('basic');
  const [seen, setSeen] = useState<Step[]>(['basic']);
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
  const [offer, , setOffer] = useLoad<Offer | null>(
    (signal) => (prices ? sales.offer(course.id, signal) : Promise.resolve(null)),
    course.id,
  );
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
  const go = (next: Step) => {
    void auto.flush();
    setStep(next);
    setSeen(seen.includes(next) ? seen : [...seen, next]);
  };
  const at = steps.indexOf(step);
  const props = { course, v, set, fields: auto.fields, onSaved };
  const pages: Record<Step, () => ReactNode> = {
    basic: () => <Basic {...props} categories={known?.categories ?? []} />,
    study: () => <Study {...props} />,
    dates: () => <Dates {...props} />,
    sale: () => offer && <Sale offer={offer} onChange={setOffer} />,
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
        onLeave={onLeave}
      />
    ),
  };
  const onSale = offer?.listed ? offer.price : null;
  return (
    <Frame
      steps={steps}
      step={step}
      onStep={go}
      status={
        <span className="flex flex-wrap items-center gap-3">
          <span role="status" className={auto.state === 'failed' ? 'text-bad font-semibold' : ''}>
            {auto.state === 'failed'
              ? `${texts.states.failed}: ${auto.message ?? ''}`
              : texts.states[auto.state]}
          </span>
          {auto.state === 'failed' && (
            <Button look="plain" onClick={() => void auto.flush()}>
              {texts.retry}
            </Button>
          )}
        </span>
      }
      preview={
        <>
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
            <span className="text-[15px]">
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
              <b>{money(onSale)}</b>
              {(offer?.parts ?? 1) > 1 && (
                <span className="text-muted block text-[15px]">
                  {texts.sale.each(
                    offer?.parts ?? 1,
                    money(eachPart(onSale, offer?.parts ?? 1)[0]),
                  )}
                </span>
              )}
            </p>
          )}
        </>
      }
    >
      {/* Un paso visto sigue montado: lo que tiene su propio botón no se pierde al ir y volver */}
      {steps
        .filter((key) => seen.includes(key))
        .map((key) => (
          <div key={key} hidden={key !== step} className={key === step ? 'grid gap-5' : ''}>
            <h2 className="text-2xl font-bold">{texts.names[key]}</h2>
            {pages[key]()}
          </div>
        ))}
      <div className="flex flex-wrap justify-between gap-3 pt-2">
        <Button look="plain" disabled={at === 0} onClick={() => go(steps[at - 1] ?? step)}>
          {texts.back}
        </Button>
        {at < steps.length - 1 && (
          <Button onClick={() => go(steps[at + 1] ?? step)}>{texts.next}</Button>
        )}
      </div>
    </Frame>
  );
}
