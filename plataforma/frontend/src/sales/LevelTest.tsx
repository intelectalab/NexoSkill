import { texts as courseTexts } from '../courses/texts';
import { LevelSteps } from '../practice/LevelSteps';
import { useSay } from '../template';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { type LevelStep, levelTest } from './api';
import { areaPath } from './Explore';
import { texts } from './texts';

const t = texts.explore;

/** «¿No sabes por dónde empezar?»: cinco preguntas, de una en una, que proponen un nivel. No es nota. */
export function LevelTest({ category }: { category: string }) {
  const [step, error, setStep] = useLoad(() => levelTest.start(category), category);
  return (
    <section className="mx-auto grid max-w-3xl gap-6">
      <header className="grid gap-1">
        <h1 className="text-3xl font-bold break-words">{t.testTitle(category)}</h1>
        <p className="text-muted">{t.noMark}</p>
      </header>
      <Loaded value={step} error={error}>
        {(now) => <Steps category={category} step={now} onNext={setStep} />}
      </Loaded>
      {step?.result == null && (
        <Link
          to={areaPath(category)}
          className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold"
        >
          {t.leave}
        </Link>
      )}
    </section>
  );
}

function Steps({
  category,
  step,
  onNext,
}: {
  category: string;
  step: LevelStep;
  onNext: (next: LevelStep) => void;
}) {
  const say = useSay();
  const { result } = step;
  return (
    <LevelSteps
      step={step}
      send={(question, key, response) => levelTest.answer(step.id, question, key, response)}
      renew={() => levelTest.start(category)}
      onNext={onNext}
    >
      {result && (
        <>
          <h2 className="text-3xl font-bold">
            {t.result(courseTexts.card.difficulties[result.difficulty])}
          </h2>
          <p className="text-lg">{t.right(result.right, step.total)}</p>
        </>
      )}
      <p>{say(t.guide)}</p>
      <Link
        to={areaPath(category)}
        className="rounded-button bg-brand text-on-brand inline-flex min-h-12 items-center px-5 font-semibold no-underline hover:brightness-110"
      >
        {say(t.see)}
      </Link>
    </LevelSteps>
  );
}
