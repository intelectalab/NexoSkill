import { Paperclip, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { Recorder } from '../questions/audio';
import { useMay } from '../permissions';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { courses, type Draft, type ShareInput } from './api';
import { type ReadyFile, readShare, summaryOf } from './share';
import { texts } from './texts';
import { send } from './uploads';

const t = texts.share;
const MOST = 15;

interface Attached {
  key: string;
  name: string;
  recorded: boolean;
  ready: ReadyFile | null;
  problem: string | null;
}

/** Un enlace pegado se presenta con el título y la imagen de su sitio. Si no los da, va igual. */
const presented = async (course: string, item: ShareInput): Promise<ShareInput> => {
  if (item.type !== 'LINK' || !item.url) return item;
  const preview = await courses.linkPreview(course, item.url).catch(() => null);
  return preview ? { ...item, title: preview.title.slice(0, 160), preview } : item;
};

/** «Comparte con tus alumnos»: se escribe, se pega o se adjunta, y se publica todo junto. */
export function ShareBox({
  course,
  young,
  onShared,
}: {
  course: Draft;
  /** Un curso de kinder: solo textos y audios. */
  young: boolean;
  onShared: (draft: Draft) => void;
}) {
  const say = useSay();
  const sends = useMay('announcements.send');
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [attached, setAttached] = useState<Attached[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [tooMany, setTooMany] = useState(false);

  const section =
    course.sections.find((s) => s.id === chosen)?.id ?? course.sections.at(-1)?.id ?? '';
  const items = readShare(
    text,
    attached.flatMap((a) => (a.ready ? [a.ready] : [])),
  );
  const sending = attached.some((a) => a.ready === null && a.problem === null);
  const broken = attached.find((a) => a.problem !== null);

  const add = (list: File[], recorded = false) => {
    setDone(null);
    const free = MOST - attached.length;
    setTooMany(list.length > free);
    for (const file of list.slice(0, free)) {
      const key = crypto.randomUUID();
      setAttached((all) => [
        ...all,
        { key, name: recorded ? t.recording : file.name, recorded, ready: null, problem: null },
      ]);
      void send(file).then((sent) =>
        setAttached((all) =>
          all.map((a) =>
            a.key !== key
              ? a
              : 'problem' in sent
                ? { ...a, problem: sent.problem }
                : { ...a, ready: { id: sent.file.id, name: file.name, kind: sent.kind, recorded } },
          ),
        ),
      );
    }
  };

  const form = useSubmit(async () => {
    const ready = await Promise.all(items.map((i) => presented(course.id, i)));
    const { draft, shown } = await courses.share(course.id, section, ready, true);
    onShared(draft);
    setText('');
    setAttached([]);
    setDone(say(shown ? t.shown : course.version === null ? t.asDraft : t.withChanges));
  });
  const problem = form.fields.items ?? form.fields.publish ?? form.fields.section_id;

  return (
    <form
      onSubmit={form.onSubmit}
      noValidate
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files.length === 0) return;
        e.preventDefault();
        add([...e.dataTransfer.files]);
      }}
      className="border-line bg-surface grid gap-3 rounded-2xl border-2 px-4 py-4 sm:px-5"
    >
      <label htmlFor={id} className="font-bold">
        {say(t.title)}
      </label>
      <textarea
        id={id}
        value={text}
        rows={2}
        maxLength={20000}
        placeholder={t.placeholder}
        onChange={(e) => {
          setText(e.target.value);
          setDone(null);
        }}
        className="border-line bg-surface min-h-15 rounded-lg border px-3 py-2.5"
      />
      {attached.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {attached.map((a) => (
            <li
              key={a.key}
              className={`flex max-w-full items-center gap-2 rounded-lg pl-3 ${a.problem ? 'bg-bad-soft text-bad' : 'bg-soft'}`}
            >
              <span className="min-w-0 py-2 break-words">
                {a.name}
                {a.problem ? (
                  <span className="font-semibold">: {a.problem}</span>
                ) : (
                  a.ready === null && <span className="text-muted"> · {t.sending}</span>
                )}
              </span>
              <button
                type="button"
                aria-label={`${texts.remove}: ${a.name}`}
                onClick={() => setAttached(attached.filter((x) => x.key !== a.key))}
                className="grid size-11 shrink-0 place-items-center"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && <p className="text-muted break-words">{t.preview(summaryOf(items))}</p>}
      <div className="flex flex-wrap items-start gap-2.5">
        <input
          ref={input}
          type="file"
          multiple
          hidden
          aria-label={t.attach}
          accept={young ? 'audio/*' : '.pdf,.docx,.xlsx,.pptx,.jpg,.jpeg,.png,.webp,.txt,audio/*'}
          onChange={(e) => {
            add([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
        <Button
          look="plain"
          className="flex items-center gap-2 px-4"
          onClick={() => input.current?.click()}
        >
          <Paperclip aria-hidden="true" className="size-5" /> {t.attach}
        </Button>
        <Recorder
          maxSeconds={600}
          again={false}
          onStart={() => setDone(null)}
          onRecorded={(audio) =>
            add([new File([audio], t.recordingFile, { type: audio.type })], true)
          }
        />
        <span className="ml-auto flex max-w-full min-w-0 items-center gap-2.5">
          <label className="flex min-w-0 items-center gap-2">
            <span>{t.where}</span>
            <select
              value={section}
              onChange={(e) => setChosen(e.target.value)}
              className="border-line bg-surface min-h-12 max-w-44 min-w-0 rounded-lg border-2 px-3"
            >
              {course.sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </label>
          <Button
            type="submit"
            className="shrink-0 px-5"
            disabled={form.busy || sending || broken !== undefined || items.length === 0}
          >
            {t.publish}
          </Button>
        </span>
      </div>
      {sends && (
        <Link
          to={`/cursos/${course.id}/anuncios`}
          open="write"
          className="text-brand-ink justify-self-end text-[0.9375rem] underline max-sm:justify-self-start"
        >
          {t.formal}
        </Link>
      )}
      {tooMany && <Notice>{t.tooMany(MOST)}</Notice>}
      {broken && <p className="text-bad font-semibold">{t.broken(broken.name)}</p>}
      {(problem ?? form.message) && <Notice>{problem ?? form.message}</Notice>}
      <p role="status" className={done ? 'text-ok font-semibold' : 'sr-only'}>
        {done}
      </p>
    </form>
  );
}
