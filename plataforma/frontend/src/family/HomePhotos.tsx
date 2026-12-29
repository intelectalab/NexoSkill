import { useRef, useState } from 'react';

import { day } from '../dates';
import { asApiError } from '../http';
import { Button } from '../ui/Button';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { type Child, family, type HomeWork } from './api';
import { texts } from './texts';

const t = texts.photos;

/** Lo que el niño hizo en casa: su familia le toma una foto y se la envía a la maestra. */
export function HomePhotos({ child }: { child: Child }) {
  const [works, error, setWorks] = useLoad((signal) => family.homeWork(child.id, signal), child.id);
  const [sending, setSending] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const chosen = useRef<HomeWork | null>(null);

  const send = async (photo: File) => {
    const work = chosen.current;
    if (!work) return;
    setSending(work.id);
    setProblem(null);
    try {
      setWorks(await family.sendPhoto(child.id, work, photo));
    } catch (e) {
      const { fields, message } = asApiError(e);
      setProblem(fields.file ?? message);
    }
    setSending(null);
  };

  return (
    <section className="border-box-line bg-box grid gap-3 rounded-2xl border px-5 py-4.5">
      <h2 className="text-2xl font-bold">{t.title}</h2>
      <p>{t.detail(child.first_name)}</p>
      {problem && <Notice>{problem}</Notice>}
      <input
        ref={picker}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label={t.send}
        tabIndex={-1}
        className="sr-only"
        onChange={(e) => {
          const photo = e.target.files?.[0];
          e.target.value = '';
          if (photo) void send(photo);
        }}
      />
      <Loaded value={works} error={error}>
        {(list) =>
          list.length === 0 ? (
            <p className="text-muted">{t.empty}</p>
          ) : (
            <ul className="divide-line divide-y">
              {list.map((work) => (
                <li
                  key={work.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="font-semibold break-words">{work.title}</p>
                    <p className="text-muted text-[0.9375rem] break-words">
                      {work.course}. {t.state[work.state]}. {t.count(work.photos)}.
                      {work.due_at && ` ${texts.play.until(day(work.due_at))}.`}
                    </p>
                  </div>
                  {work.room && (
                    <Button
                      look="plain"
                      disabled={sending !== null}
                      aria-label={`${work.photos > 0 ? t.another : t.send}: ${work.title}`}
                      onClick={() => {
                        chosen.current = work;
                        picker.current?.click();
                      }}
                    >
                      {sending === work.id ? t.sending : work.photos > 0 ? t.another : t.send}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </section>
  );
}
