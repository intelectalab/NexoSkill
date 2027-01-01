import { CircleCheck, CircleHelp, Info } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { scanned } from '../files';
import { asApiError } from '../http';
import type { Result } from '../questions/api';
import { Player } from '../questions/Player';
import { type Stage, StageContext } from '../questions/stage';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Pause, read, type Room, roomOf, video, type VideoState } from './api';
import { clock } from './clock';
import { card } from './common';
import type { Control } from './players';
import { texts } from './texts';
import { VideoFrame } from './VideoFrame';

const t = texts.video;

const isClosed = (p: Pause) => Boolean(p.question?.result && p.question.result.state !== 'RETRY');
/** Más que esto entre dos avisos no es reproducir: es saltar. */
const JUMP = 2;
const SAVE_EVERY = 10;

export function Video({
  courseId,
  itemId,
  title,
  sample,
}: {
  courseId: string;
  itemId: string;
  title: string;
  /** La vista previa de un formulario: no pide nada. */
  sample?: VideoState;
}) {
  const room = roomOf('video', courseId, itemId);
  const [shown, error] = useLoad(
    (signal) => (sample ? Promise.resolve(sample) : read<VideoState>(room, signal)),
    room,
  );
  const [fresh, setFresh] = useState<{ state: VideoState; turn: number } | null>(null);
  if (shown === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;
  return (
    <Watch
      key={fresh?.turn ?? 0}
      room={room}
      initial={fresh?.state ?? shown}
      title={title}
      onAgain={(state) => setFresh((f) => ({ state, turn: (f?.turn ?? 0) + 1 }))}
    />
  );
}

function Watch({
  room,
  initial,
  title,
  onAgain,
}: {
  room: Room;
  initial: VideoState;
  title: string;
  /** Empezó otro intento de sus preguntas. */
  onAgain: (state: VideoState) => void;
}) {
  const [pass, setPass] = useState(initial.pass ?? null);
  const again = useSubmit(async () => onAgain(await video.again(room)));
  const [pauses, setPauses] = useState(initial.pauses);
  const [active, setActive] = useState<string | null>(null);
  const [done, setDone] = useState(
    initial.ended &&
      initial.pauses.every((p) => !p.required || isClosed(p)) &&
      (!initial.pass || (initial.pass.got ?? -1) >= initial.pass.needed),
  );
  const [problem, setProblem] = useState<string | null>(null);
  /** Hasta dónde llegó, para saber qué pausas ya se pueden repasar. */
  const [reached, setReached] = useState(initial.max);
  const control = useRef<Control | null>(null);
  const panel = useRef<HTMLElement>(null);
  /** Lo que cambia muchas veces por segundo no necesita dibujarse. */
  const now = useRef({ at: initial.last - 0.01, max: initial.max, saved: initial.last });
  /** Las que ya se detuvieron en esta visita: un texto o una pregunta opcional no insiste. */
  const passed = useRef(new Set<string>());

  const current = pauses.find((p) => p.id === active) ?? null;
  const blocks = (p: Pause) => initial.open && p.required && !isClosed(p);

  const save = (ended = false) => {
    now.current.saved = now.current.at;
    video.progress(room, Math.floor(Math.max(0, now.current.at)), ended).then(
      (r) => {
        setProblem(null);
        if (r.done) setDone(true);
      },
      (e: unknown) => {
        if (ended) setProblem(asApiError(e).message);
      },
    );
  };
  // Al cerrar la pestaña o cambiar de aplicación se guarda por dónde iba
  useEffect(() => {
    const leave = () => {
      if (document.visibilityState === 'hidden' && now.current.at > 0) save();
    };
    document.addEventListener('visibilitychange', leave);
    return () => document.removeEventListener('visibilitychange', leave);
  });

  const stop = (p: Pause) => {
    passed.current.add(p.id);
    control.current?.pause();
    // En pantalla completa no se vería la pregunta, que va debajo del video
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    setActive(p.id);
    setReached((r) => Math.max(r, p.at));
    now.current.at = Math.max(now.current.at, p.at);
    save();
  };
  useEffect(() => {
    if (active === null) return;
    panel.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [active]);

  const jump = (second: number) => {
    now.current.at = second - 0.01;
    control.current?.seek(second);
  };

  const onTime = (second: number) => {
    const last = now.current.at;
    // Sigue detenido en una pregunta que hay que responder: darle a reproducir no la salta
    if (current && blocks(current)) {
      if (second > current.at + 1) {
        control.current?.pause();
        jump(current.at);
      }
      return;
    }
    if (initial.no_skip && !done && second > now.current.max + JUMP) {
      jump(now.current.max);
      return;
    }
    const played = second >= last && second - last <= JUMP;
    const next = pauses.find(
      (p) =>
        p.at <= second &&
        !isClosed(p) &&
        (blocks(p) || (played && p.at > last && !passed.current.has(p.id))),
    );
    if (current && second > current.at + 1) setActive(null);
    if (next && next.id !== active) {
      if (second > next.at + 1) jump(next.at);
      now.current.at = next.at;
      now.current.max = Math.max(now.current.max, next.at);
      stop(next);
      return;
    }
    now.current.at = second;
    now.current.max = Math.max(now.current.max, second);
    if (Math.abs(second - now.current.saved) >= SAVE_EVERY) save();
  };

  const onEnd = () => {
    const pending = pauses.find(blocks);
    if (pending) {
      jump(pending.at);
      stop(pending);
      return;
    }
    save(true);
  };

  const go = (second: number | null) => {
    setActive(null);
    if (second !== null) jump(second);
    control.current?.play();
  };

  /** Otra vez lo que se acaba de ver, y al llegar se detiene de nuevo. */
  const back = (p: Pause, second: number) => {
    passed.current.delete(p.id);
    go(second);
  };
  /** Desde dónde se vuelve a ver: lo que eligió el docente o, si no, la pausa de antes. */
  const startOf = (p: Pause) =>
    p.rewind ?? Math.max(0, ...pauses.filter((x) => x.at < p.at).map((x) => x.at + 1));

  return (
    <div className="grid gap-5">
      {initial.text && <RichText text={initial.text} />}
      {!initial.open && <p className="font-semibold">{t.closed}</p>}
      <VideoFrame
        onControl={(made) => (control.current = made)}
        source={initial.source}
        captions={initial.captions ?? null}
        title={title}
        start={initial.last > 0 ? t.resume(clock(initial.last)) : null}
        onReady={() => {
          if (initial.last > 0) control.current?.seek(initial.last);
        }}
        onTime={onTime}
        onEnd={onEnd}
      />
      {problem && <Notice>{problem}</Notice>}
      {initial.min != null && initial.open && !done && (
        <p className="text-muted">{t.min(initial.min)}</p>
      )}
      {pass && initial.open && !done && (
        <div className="flex flex-wrap items-center gap-3">
          <p className={pass.got === null ? 'text-muted' : 'font-semibold'}>
            {pass.got === null || pass.got >= pass.needed
              ? t.pass(pass.needed)
              : t.short(pass.got, pass.needed)}
          </p>
          {pass.got !== null && pass.got < pass.needed && (
            <Button look="plain" onClick={again.run} disabled={again.busy}>
              {t.retake}
            </Button>
          )}
          {again.message && <Notice>{again.message}</Notice>}
        </div>
      )}
      <p role="status" className={done ? 'text-ok text-lg font-semibold' : 'sr-only'}>
        {done && t.finished}
      </p>

      {current && (
        <section
          key={current.id}
          ref={panel}
          tabIndex={-1}
          aria-label={current.kind === 'NOTE' ? t.note : t.question}
          className={`${card} border-brand-ink scroll-m-4 outline-none sm:p-8`}
        >
          <p className="text-muted">
            {current.kind === 'NOTE' ? t.note : t.question} · {clock(current.at)}
          </p>
          {current.kind === 'NOTE' || current.question === null ? (
            <>
              <RichText text={current.text} />
              <Button className="justify-self-start" onClick={() => go(null)}>
                {t.continue}
              </Button>
            </>
          ) : (
            <Question
              room={room}
              pause={current}
              open={initial.open}
              onResult={(result, response, finished) => {
                setPauses((list) =>
                  list.map((p) =>
                    p.id === current.id && p.question
                      ? { ...p, question: { ...p.question, result, response } }
                      : p,
                  ),
                );
                if (finished) setDone(true);
                // Al cerrar la última se sabe si llegó a la nota
                if (pass && result.state !== 'RETRY')
                  read<VideoState>(room).then(
                    (s) => setPass(s.pass ?? null),
                    () => undefined,
                  );
              }}
              onGo={go}
              from={startOf(current)}
              onBack={(second) => back(current, second)}
            />
          )}
        </section>
      )}

      {pauses.length > 0 && (
        <nav aria-label={t.pauses} className="grid gap-2">
          <h2 className="text-xl font-bold">{t.pauses}</h2>
          <ol className="flex flex-wrap gap-2">
            {pauses.map((p) => {
              const Icon = p.kind === 'NOTE' ? Info : isClosed(p) ? CircleCheck : CircleHelp;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-current={p.id === active ? 'step' : undefined}
                    // Lo que todavía no se vio se abre al llegar; lo visto se puede repasar
                    disabled={p.at > reached && !isClosed(p) && !done}
                    onClick={() => stop(p)}
                    className="border-line hover:bg-soft aria-[current=step]:border-brand-ink flex min-h-11 items-center gap-2 rounded-full border-2 px-4 font-semibold tabular-nums disabled:opacity-50"
                  >
                    <Icon
                      aria-hidden="true"
                      className={`size-5 ${isClosed(p) ? 'text-ok' : 'text-brand-ink'}`}
                    />
                    {clock(p.at)}
                    <span className="sr-only">
                      {p.kind === 'NOTE'
                        ? t.note
                        : `${t.question}, ${isClosed(p) ? t.done : t.pending}`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          {initial.no_skip && !done && <p className="text-muted">{t.noSkip}</p>}
        </nav>
      )}
    </div>
  );
}

function Question({
  room,
  pause,
  open,
  onResult,
  onGo,
  from,
  onBack,
}: {
  room: Room;
  pause: Pause;
  open: boolean;
  onResult: (result: Result, response: unknown, done: boolean) => void;
  onGo: (second: number | null) => void;
  from: number;
  onBack: (second: number) => void;
}) {
  // Si la red falla, el reintento lleva la misma clave: la respuesta no cuenta dos veces
  const pending = useRef<{ body: string; key: string } | null>(null);
  const { question } = pause;
  if (question === null) return null;

  const stage: Stage = {
    record: async (audio) => {
      const file = await video.record(room, pause.id, audio);
      await scanned(file);
      return file;
    },
    renewAudio: async () => {
      const fresh = await read<VideoState>(room);
      return String(fresh.pauses.find((p) => p.id === pause.id)?.question?.prompt.audio);
    },
    voice: '',
  };
  const check = async (response: unknown) => {
    const body = JSON.stringify(response);
    if (pending.current?.body !== body) pending.current = { body, key: crypto.randomUUID() };
    const { result, done } = await video.answer(room, pause.id, pending.current.key, response);
    pending.current = null;
    onResult(result, response, done);
    return result;
  };
  return (
    <>
      <StageContext value={stage}>
        <Player
          kind={question.kind}
          prompt={question.prompt}
          response={question.response}
          result={question.result}
          review={question.review}
          onCheck={check}
        >
          <Button className="justify-self-start" onClick={() => onGo(null)}>
            {t.continue}
          </Button>
        </Player>
      </StageContext>
      {!isClosed(pause) && (
        <div className="flex flex-wrap gap-3 empty:hidden">
          {/* También antes de responder: se trata de entenderlo, no de atraparlo */}
          {from < pause.at && (
            <Button look="plain" onClick={() => onBack(from)}>
              {t.again(clock(from))}
            </Button>
          )}
          {(!pause.required || !open) && (
            <Button look="plain" onClick={() => onGo(null)}>
              {t.skip}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
