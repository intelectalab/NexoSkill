import { Button } from '../ui/Button';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { practice } from './api';
import { LevelSteps } from './LevelSteps';
import { Back, usePlace } from './place';
import { texts } from './texts';
import { useStart } from './topics';

const t = texts.levelTest;

/** «¿Por dónde empiezo?» de un tema: cinco preguntas que proponen un nivel. No es nota. */
export function TopicLevel({ topic }: { topic: string }) {
  const { base, course } = usePlace();
  const [step, error, setStep] = useLoad(() => practice.level(topic), topic);
  const { start, busy, message } = useStart();
  const result = step?.result;
  return (
    <main className="mx-auto grid max-w-3xl gap-6 p-4">
      <Back to={course === null ? `${base}/temas` : base}>{texts.session.back}</Back>
      <header className="grid gap-1">
        <h1 className="text-3xl font-bold break-words">
          {step?.topic === undefined ? t.title : t.of(step.topic)}
        </h1>
        <p className="text-muted">{t.noMark}</p>
      </header>
      <Loaded value={step} error={error}>
        {(now) => (
          <LevelSteps
            step={now}
            send={(question, key, response) =>
              practice.answerLevel(now.id, question, key, response)
            }
            renew={() => practice.level(topic)}
            onNext={(next) => setStep({ topic: now.topic, ...next })}
          >
            {result && (
              <>
                <h2 className="text-3xl font-bold">
                  {result.level ? t.start(result.level) : t.closed}
                </h2>
                <p className="text-lg">{t.right(result.right, now.total)}</p>
                {message && <Notice>{message}</Notice>}
                {result.level && (
                  <Button disabled={busy} onClick={() => start(topic, result.level ?? 1)}>
                    {texts.path.go(result.level)}
                  </Button>
                )}
              </>
            )}
          </LevelSteps>
        )}
      </Loaded>
    </main>
  );
}
