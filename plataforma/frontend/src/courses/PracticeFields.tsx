import { texts as questions } from '../questions/texts';
import type { Level } from '../questions/api';
import { categoryPath } from '../questions/categories';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { courses } from './api';
import { texts } from './texts';
import { useSay } from '../template';

const t = texts.practice;

export interface PracticeChoice {
  topic: string;
  level: Level | null;
}

/** De qué categoría y en qué nivel. Solo salen las que hoy tienen preguntas. */
export function PracticeFields({
  courseId,
  value,
  onChange,
  errors,
}: {
  courseId: string;
  value: PracticeChoice;
  onChange: (next: PracticeChoice) => void;
  errors: Record<string, string>;
}) {
  const say = useSay();
  const [found, error] = useLoad((signal) => courses.practiceTopics(courseId, signal), courseId);
  if (found === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;
  const { topics, withoutLevel } = found;
  const left = withoutLevel > 0 && (
    <p className="text-warn">{questions.withoutLevel(withoutLevel)}</p>
  );
  if (topics.length === 0)
    return (
      <div className="grid gap-3">
        <Notice>{t.none}</Notice>
        {left}
      </div>
    );
  const levels = topics.find((x) => x.id === value.topic)?.levels ?? [];
  return (
    <div className="grid gap-4">
      <Select
        label={t.topic}
        options={{
          '': t.choose,
          ...Object.fromEntries(topics.map((x) => [x.id, categoryPath(x)])),
        }}
        value={value.topic}
        onChange={(e) => {
          const next = topics.find((x) => x.id === e.target.value);
          onChange({ topic: e.target.value, level: next?.levels[0] ?? null });
        }}
        error={errors.topic_id}
      />
      <Select
        label={t.level}
        options={{
          ...(value.level === null && { '': t.chooseLevel }),
          ...Object.fromEntries(levels.map((n) => [n, questions.levels[n]])),
        }}
        value={value.level ?? ''}
        onChange={(e) =>
          onChange({ ...value, level: levels.find((n) => String(n) === e.target.value) ?? null })
        }
        error={errors.level}
      />
      <p className="text-muted">{say(t.hint)}</p>
      {left}
    </div>
  );
}
