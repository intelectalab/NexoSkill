import { Download, Eye, X } from 'lucide-react';
import { useState } from 'react';

import { when } from '../dates';
import { type FileInfo, scanned } from '../files';
import { asApiError } from '../http';
import { size } from '../courses/texts';
import { useSay } from '../template';
import { useGuest } from '../teachers/guest';
import { texts as teacherTexts } from '../teachers/texts';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { PenScore, TeacherNote } from '../ui/Pen';
import { RichText } from '../ui/RichText';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type LearnerTask, task, type WorkType } from './api';
import { CriteriaShown, Marks } from './Rubric';
import { texts } from './texts';

const t = texts.task;
const card = 'border-line bg-surface grid gap-5 rounded-2xl border p-5 sm:p-8';
const accept: Record<WorkType, string> = {
  PDF: '.pdf',
  IMAGE: 'image/jpeg,image/png,image/webp',
  WORD: '.docx',
  EXCEL: '.xlsx',
  ZIP: '.zip',
};

export function FileLine({ file, onRemove }: { file: FileInfo; onRemove?: () => void }) {
  return (
    <li className="bg-soft flex items-center gap-x-3 rounded-xl py-1 pr-2 pl-4">
      <span className="min-w-0 flex-1 py-2">
        <span className="font-semibold break-words">{file.name}</span>{' '}
        <span className="text-muted">{size(file.size)}</span>
      </span>
      <span className="flex shrink-0 items-center">
        {file.view && (
          <a
            href={file.view}
            target="_blank"
            rel="noreferrer"
            aria-label={t.view(file.name)}
            className="hover:bg-surface grid size-11 place-items-center rounded-full"
          >
            <Eye aria-hidden="true" className="size-5" />
          </a>
        )}
        {file.url ? (
          <a
            href={file.url}
            download={file.name}
            aria-label={t.download(file.name)}
            className="hover:bg-surface grid size-11 place-items-center rounded-full"
          >
            <Download aria-hidden="true" className="size-5" />
          </a>
        ) : (
          file.status === 'PENDING' && <span className="text-muted">{t.checking}</span>
        )}
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={t.remove(file.name)}
            className="hover:bg-surface grid size-11 place-items-center rounded-full"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        )}
      </span>
    </li>
  );
}

export function Task({
  courseId,
  itemId,
  sample,
}: {
  courseId: string;
  itemId: string;
  /** La vista previa de un formulario: no pide nada. */
  sample?: LearnerTask;
}) {
  const [shown, error, setShown] = useLoad(
    (signal) => (sample ? Promise.resolve(sample) : task.get(courseId, itemId, signal)),
    `${courseId}/${itemId}`,
  );
  const say = useSay();
  if (shown === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;

  const { work } = shown;
  return (
    <div className="grid gap-6">
      <section className={card}>
        <div>
          <p className="text-lg font-semibold">
            {shown.due_at ? t.due(when(shown.due_at)) : t.noDue}
          </p>
          {shown.extended && <p className="text-ok font-semibold">{say(t.extended)}</p>}
          {shown.late === 'PENALTY' && shown.due_at && (
            <p className="text-muted">{t.penalty(Number(shown.penalty))}</p>
          )}
        </div>
        <RichText text={shown.text} />
        {shown.files.length > 0 && (
          <div className="grid gap-2">
            <h2 className="font-semibold">{t.guides}</h2>
            <ul className="grid gap-2">
              {shown.files.map((f) => (
                <FileLine key={f.id} file={f} />
              ))}
            </ul>
          </div>
        )}
        {shown.criteria.length > 0 && work?.status !== 'GRADED' && (
          <div>
            <h2 className="font-semibold">{t.criteria}</h2>
            <CriteriaShown criteria={shown.criteria} />
          </div>
        )}
        {shown.by_team && (
          <div className="bg-soft grid gap-1 rounded-xl p-4">
            {shown.team ? (
              <>
                <p className="font-semibold">{t.team(shown.team.name)}</p>
                <p>{shown.team.members.join(', ')}</p>
                <p className="text-muted">{t.teamNote}</p>
              </>
            ) : (
              <p>{t.noTeam}</p>
            )}
          </div>
        )}
      </section>

      {work && work.status !== 'DRAFT' && (
        <section className={card}>
          <div>
            <h2 className="text-2xl font-bold">{t.states[work.status]}</h2>
            {work.submitted_at && (
              <p className="text-muted">
                {t.at(when(work.submitted_at))}
                {work.late_days > 0 && ` · ${t.late(work.late_days)}`}
              </p>
            )}
          </div>
          {work.grade !== null && (
            <div>
              <p className="font-semibold">{t.grade}</p>
              <PenScore>{work.grade}</PenScore>
              {work.without_penalty && (
                <p className="text-muted">{t.without(work.without_penalty)}</p>
              )}
            </div>
          )}
          {work.feedback && (
            <div>
              <p className="font-semibold">{t.feedback}</p>
              <TeacherNote text={work.feedback} />
            </div>
          )}
          {work.status === 'GRADED' && work.marks.length > 0 && <Marks marks={work.marks} />}
        </section>
      )}

      {shown.can_submit ? (
        <Hand
          key={work?.status}
          courseId={courseId}
          itemId={itemId}
          shown={shown}
          onSaved={setShown}
        />
      ) : (
        <section className={card}>
          <h2 className="text-2xl font-bold">{t.yours}</h2>
          {work?.status !== 'GRADED' && <p className="font-semibold">{t.closed}</p>}
          {work?.text && <p className="break-words whitespace-pre-wrap">{work.text}</p>}
          {work !== null && work.files.length > 0 && (
            <ul className="grid gap-2">
              {work.files.map((f) => (
                <FileLine key={f.id} file={f} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function Hand({
  courseId,
  itemId,
  shown,
  onSaved,
}: {
  courseId: string;
  itemId: string;
  shown: LearnerTask;
  onSaved: (next: LearnerTask) => void;
}) {
  const say = useSay();
  const guest = useGuest();
  const [text, setText] = useState(shown.work?.text ?? '');
  const [list, setList] = useState<FileInfo[]>(shown.work?.files ?? []);
  const [state, setState] = useState<'idle' | 'uploading' | 'scanning'>('idle');
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const handed = shown.work?.status === 'SUBMITTED';

  const send = async (submit: boolean) => {
    setNotice(null);
    const next = await task.save(courseId, itemId, {
      text,
      file_ids: list.map((f) => f.id),
      submit,
    });
    setList(next.work?.files ?? []);
    setNotice(submit ? t.handed : t.draftSaved);
    onSaved(next);
  };
  const hand = useSubmit(() => send(true));
  const draft = useSubmit(() => send(false));
  const fields = { ...hand.fields, ...draft.fields };
  const message = hand.message ?? draft.message;

  const add = async (chosen: File[]) => {
    setProblem(null);
    setNotice(null);
    for (const file of chosen) {
      setState('uploading');
      try {
        const stored = await task.upload(courseId, itemId, file);
        setState('scanning');
        const status = stored.status === 'PENDING' ? await scanned(stored.id) : stored.status;
        if (status === 'INFECTED') setProblem(t.infected);
        else setList((now) => [...now, { ...stored, status }]);
      } catch (e) {
        setProblem(asApiError(e).fields.file ?? asApiError(e).message);
      }
    }
    setState('idle');
  };

  return (
    <form
      className={card}
      noValidate
      onSubmit={(e) => {
        if (state === 'idle') hand.onSubmit(e);
        else e.preventDefault();
      }}
    >
      <h2 className="text-2xl font-bold">{t.yours}</h2>
      {shown.is_late && (
        <p className="text-warn font-semibold">
          {t.lateNow} {shown.late === 'PENALTY' && t.penalty(Number(shown.penalty))}
        </p>
      )}
      {shown.allow_text && (
        <TextArea
          label={t.text}
          rows={8}
          maxLength={20000}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setNotice(null);
          }}
          error={fields.text}
        />
      )}
      {guest && shown.allow_file && <p className="text-muted">{teacherTexts.guestFiles}</p>}
      {shown.allow_file && !guest && (
        <div className="grid gap-3">
          {list.length > 0 && (
            <ul className="grid gap-2" aria-label={t.files}>
              {list.map((f) => (
                <FileLine
                  key={f.id}
                  file={f}
                  onRemove={() => {
                    setList(list.filter((x) => x.id !== f.id));
                    setNotice(null);
                  }}
                />
              ))}
            </ul>
          )}
          {list.length < Number(shown.max_files) && (
            <Field
              label={t.add}
              hint={
                state === 'idle'
                  ? t.addHint(
                      shown.types.map((x) => texts.workTypes[x]).join(', '),
                      Number(shown.max_files),
                      Number(shown.max_mb),
                    )
                  : t[state]
              }
              type="file"
              multiple
              accept={shown.types.map((x) => accept[x]).join(',')}
              disabled={state !== 'idle'}
              className="py-2.5"
              onChange={(e) => {
                const chosen = [...(e.target.files ?? [])];
                e.target.value = '';
                void add(chosen);
              }}
              error={problem ?? fields.file_ids}
            />
          )}
        </div>
      )}
      {message && <Notice>{message}</Notice>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={hand.busy || draft.busy || state !== 'idle'}>
          {handed ? t.handAgain : shown.team ? t.teamHand : t.hand}
        </Button>
        {!handed && (
          <Button
            look="plain"
            onClick={draft.run}
            disabled={hand.busy || draft.busy || state !== 'idle'}
          >
            {t.draft}
          </Button>
        )}
      </div>
      <p role="status" className={notice ? 'text-ok font-semibold' : 'sr-only'}>
        {notice && say(notice)}
      </p>
    </form>
  );
}
