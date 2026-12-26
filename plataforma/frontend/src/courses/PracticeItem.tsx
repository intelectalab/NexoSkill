import { useStart } from '../practice/topics';
import { texts as questions } from '../questions/texts';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import type { PracticeSettings } from './api';
import { texts } from './texts';

const t = texts.learn;

/** «Práctica por niveles»: el tema y el nivel que pide el curso. Se completa al terminar una práctica. */
export function PracticeItem({ practice, done }: { practice: PracticeSettings; done: boolean }) {
  const { busy, message, start } = useStart();
  return (
    <div className="border-line bg-surface grid justify-items-start gap-4 rounded-2xl border p-5 sm:p-8">
      <p>
        <strong className="block text-xl break-words">{practice.topic}</strong>
        <span className="text-muted">{questions.levels[practice.level]}</span>
      </p>
      <p className={done ? 'text-ok font-semibold' : ''}>{done ? t.practiced : t.toPractice}</p>
      {message && <Notice>{message}</Notice>}
      <Button disabled={busy} onClick={() => start(practice.topic_id, practice.level)}>
        {done ? t.practiceAgain : t.practice}
      </Button>
    </div>
  );
}
