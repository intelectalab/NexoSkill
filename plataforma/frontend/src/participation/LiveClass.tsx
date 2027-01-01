import { ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';

import { when } from '../dates';
import { hrefOf } from '../router';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { useLoad } from '../ui/useLoad';
import { type ClassState, read, roomOf } from './api';
import { card } from './common';
import { texts } from './texts';
import { useSay } from '../template';

const t = texts.class;

const link =
  'inline-flex min-h-12 items-center gap-2 justify-self-start rounded-full px-6 font-semibold no-underline';

/** El enlace de la reunión no llega a esta pantalla: el servidor lo da al entrar, y solo a quien está en el curso. */
export function LiveClass({
  courseId,
  itemId,
  sample,
}: {
  courseId: string;
  itemId: string;
  /** La vista previa de un formulario: no pide nada. */
  sample?: ClassState;
}) {
  const say = useSay();
  const room = roomOf('class', courseId, itemId);
  const [turn, setTurn] = useState(0);
  const [shown, error] = useLoad(
    (signal) => (sample ? Promise.resolve(sample) : read<ClassState>(room, signal)),
    `${room} ${String(turn)}`,
  );

  // El botón aparece solo cuando se abre la sala
  const wait = shown?.state === 'SOON' ? shown.opens_in : null;
  useEffect(() => {
    if (wait === null) return;
    const timer = setTimeout(() => setTurn((n) => n + 1), Math.min(wait + 1, 3600) * 1000);
    return () => clearTimeout(timer);
  }, [wait, turn]);
  // Al volver de la otra pestaña, quién entró se ve al día
  useEffect(() => {
    const refresh = () => setTurn((n) => n + 1);
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  if (shown === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;

  const provider = t.providers[shown.provider];
  return (
    <div className="grid gap-5">
      <section className={card}>
        <p className={`text-xl font-bold ${shown.cancelled ? 'line-through' : ''}`}>
          {t.at(when(shown.starts_at), shown.minutes)}
        </p>
        {shown.text && <RichText text={shown.text} />}
        {shown.cancelled ? (
          <p className="text-warn text-lg font-semibold">{t.cancelled}</p>
        ) : shown.state === 'OPEN' || shown.staff ? (
          <>
            <a
              href={hrefOf(`/api/v1${room}/join`)}
              target="_blank"
              rel="noopener noreferrer"
              className={`bg-brand text-on-brand ${link}`}
            >
              {t.join} <ExternalLink aria-hidden="true" className="size-5" />
            </a>
            <p className="text-muted">{t.note(provider)}</p>
          </>
        ) : (
          <p className="text-lg font-semibold">{shown.state === 'SOON' ? t.soon : t.ended}</p>
        )}
        {shown.recording ? (
          <a
            href={hrefOf(`/api/v1${room}/recording`)}
            target="_blank"
            rel="noopener noreferrer"
            className={`border-line hover:bg-soft border-2 ${link}`}
          >
            {t.recording} <ExternalLink aria-hidden="true" className="size-5" />
          </a>
        ) : (
          shown.state === 'ENDED' &&
          !shown.cancelled &&
          !shown.staff && <p className="text-muted">{say(t.noRecording)}</p>
        )}
      </section>
      {shown.joined && (
        <section className={card}>
          <div>
            <h2 className="text-xl font-bold">{t.joined}</h2>
            <p className="text-muted">{t.joinedNote}</p>
          </div>
          {shown.joined.length === 0 ? (
            <p>{t.nobody}</p>
          ) : (
            <ul className="divide-line divide-y">
              {shown.joined.map((j, i) => (
                <li key={i} className="flex flex-wrap justify-between gap-x-4 py-2">
                  <span className="font-semibold">{j.name}</span>
                  <span className="text-muted">{when(j.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
