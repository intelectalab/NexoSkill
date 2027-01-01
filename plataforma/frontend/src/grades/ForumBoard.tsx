import { Empty } from '../ui/Empty';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';

import { when } from '../dates';
import { useMay } from '../permissions';
import { navigate } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { PenScore, TeacherNote } from '../ui/Pen';
import { RichText } from '../ui/RichText';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type ForumBoard as Board, forumGrades, type ForumWork } from './api';
import { GradeInput } from './GradeInput';
import { texts } from './texts';

const t = texts.forum;
const card = 'border-line bg-surface grid content-start gap-4 rounded-2xl border p-5';

/** Calificar un foro: quién escribió, y al abrir a una persona, todo lo suyo junto. */
export function ForumBoard({
  courseId,
  itemId,
  base,
  student,
}: {
  courseId: string;
  itemId: string;
  base: string;
  student: string | undefined;
}) {
  const say = useSay();
  const [board, error, setBoard] = useLoad(
    (signal) => forumGrades.board(courseId, itemId, signal),
    itemId,
  );
  const back = (
    <Link
      to={student ? `${base}/calificar` : base}
      className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
    >
      <ArrowLeft aria-hidden="true" className="size-5" /> {student ? t.all : t.back}
    </Link>
  );
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {back}
      <Loaded value={board} error={error}>
        {(shown) => {
          const one = shown.people.find((p) => p.id === student);
          if (one)
            return (
              <One
                key={one.id}
                courseId={courseId}
                itemId={itemId}
                person={one}
                scale={shown.scale}
                onSaved={(next) => {
                  setBoard(next);
                  const at = next.people.findIndex((p) => p.id === one.id);
                  const after = [...next.people.slice(at + 1), ...next.people.slice(0, at)].find(
                    (p) => p.state === 'REVIEW',
                  );
                  navigate(`${base}/calificar${after ? `/${after.id}` : ''}`);
                }}
              />
            );
          const asking = shown.people.filter((p) => p.state === 'REVIEW');
          const waiting = asking.length;
          // Primero quien espera su nota
          const ordered = [...asking, ...shown.people.filter((p) => p.state !== 'REVIEW')];
          return (
            <section className="grid gap-3">
              <h2 className="text-2xl font-bold">{t.title}</h2>
              <p>{waiting === 0 ? t.upToDate : t.waiting(waiting)}</p>
              {shown.people.length === 0 && <p className="text-muted">{say(t.empty)}</p>}
              <ul className="sheet divide-line divide-y">
                {ordered.map((p) => (
                  <li key={p.id}>
                    <Link
                      to={`${base}/calificar/${p.id}`}
                      className="hover:bg-soft flex min-h-16 items-center gap-4 px-2 py-3 no-underline"
                    >
                      <span className="grid min-w-0 flex-1">
                        <span className="text-lg font-semibold break-words">{p.name}</span>
                        <span className="text-muted">{t.messages(p.messages)}</span>
                      </span>
                      <span
                        className={
                          p.grade !== null
                            ? 'font-semibold tabular-nums'
                            : p.state === 'REVIEW'
                              ? 'text-warn font-semibold'
                              : 'text-muted'
                        }
                      >
                        {p.grade ?? (p.state === 'REVIEW' ? t.pending : t.none)}
                      </span>
                      <ChevronRight aria-hidden="true" className="text-muted size-5 shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        }}
      </Loaded>
    </div>
  );
}

function One({
  courseId,
  itemId,
  person,
  scale,
  onSaved,
}: {
  courseId: string;
  itemId: string;
  person: Board['people'][number];
  scale: Board['scale'];
  onSaved: (next: Board) => void;
}) {
  const [work, error] = useLoad(
    (signal) => forumGrades.one(courseId, itemId, person.id, signal),
    person.id,
  );
  return (
    <Loaded value={work} error={error}>
      {(shown) => (
        <div className="grid items-start gap-5 lg:grid-cols-[3fr_2fr]">
          <section className={card}>
            <h2 className="text-2xl font-bold break-words">{person.name}</h2>
            {shown.messages.length === 0 && <p className="text-muted">{t.wroteNothing}</p>}
            <ul className="divide-line divide-y">
              {shown.messages.map((m) => (
                <li
                  key={`${m.topic}${m.at}`}
                  className="grid grid-cols-[minmax(0,1fr)] gap-1.5 py-4"
                >
                  <p className="text-muted text-[0.9375rem] break-words">
                    {m.reply ? t.replied(m.title) : (m.title ?? t.wrote)}, {when(m.at)}
                  </p>
                  <RichText text={m.body} />
                </li>
              ))}
            </ul>
          </section>
          <Grade
            person={person}
            scale={scale}
            work={shown}
            save={(body) => forumGrades.grade(courseId, itemId, person.id, body).then(onSaved)}
          />
        </div>
      )}
    </Loaded>
  );
}

function Grade({
  person,
  scale,
  work,
  save,
}: {
  person: Board['people'][number];
  scale: Board['scale'];
  work: ForumWork;
  save: (body: { grade: string; feedback: string }) => Promise<void>;
}) {
  const say = useSay();
  const may = useMay('grades.change');
  const [grade, setGrade] = useState(work.grade);
  const [feedback, setFeedback] = useState(work.feedback);
  const form = useSubmit(() => save({ grade, feedback }));
  if (person.changed || !may)
    return (
      <section className={card}>
        <h2 className="text-2xl font-bold">{t.grade}</h2>
        {person.grade === null ? <Empty>{t.none}</Empty> : <PenScore>{person.grade}</PenScore>}
        {work.feedback && <TeacherNote text={work.feedback} />}
        {person.changed && <p className="text-muted">{t.changed}</p>}
      </section>
    );
  return (
    <form className={card} noValidate onSubmit={form.onSubmit}>
      {form.message && <Notice>{form.message}</Notice>}
      <GradeInput
        label={t.grade}
        scale={scale}
        value={grade}
        onChange={setGrade}
        error={form.fields.grade}
      />
      <TextArea
        label={say(texts.work.feedback)}
        hint={texts.work.feedbackHint}
        rows={4}
        maxLength={4000}
        value={feedback}
        onChange={(e) => setFeedback(e.target.value)}
        error={form.fields.feedback}
      />
      <Button type="submit" className="justify-self-start" disabled={form.busy}>
        {texts.work.save}
      </Button>
    </form>
  );
}

/** Lo que ve el alumno arriba de su foro: que lleva nota, y la nota cuando ya la tiene. */
export function MyForumGrade({ courseId, itemId }: { courseId: string; itemId: string }) {
  const say = useSay();
  const [mine] = useLoad((signal) => forumGrades.mine(courseId, itemId, signal), itemId);
  if (mine === null) return null;
  return mine.grade === null ? (
    <p className="font-semibold">{mine.waiting ? say(t.wait) : say(t.counts)}</p>
  ) : (
    <section className={card} aria-label={texts.task.grade}>
      <PenScore>{mine.grade}</PenScore>
      {mine.feedback && <TeacherNote text={mine.feedback} />}
    </section>
  );
}
