import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { Landing } from '../api';
import { texts } from '../texts';
import { movieFor, type MovieName } from './movies';

const t = texts.tour;
const ROUND = 'grid size-11 shrink-0 place-items-center rounded-full bg-white/13 hover:bg-white/20';

function say(text: string): void {
  speechSynthesis.cancel();
  const words = new SpeechSynthesisUtterance(text);
  words.lang = 'es-PE';
  words.rate = 1.04;
  const voices = speechSynthesis.getVoices().filter(({ lang }) => lang.startsWith('es'));
  const near = voices.find(({ lang }) => /PE|MX|US|419/.test(lang)) ?? voices[0];
  if (near) words.voice = near;
  speechSynthesis.speak(words);
}

/** Al empezar un video se detiene el otro. */
let stopOther: (() => void) | null = null;

/** Un video animado: se dibuja en la página, con subtítulos y, si se pide, con la voz del navegador. */
export function Movie({
  name,
  landing,
  small = false,
}: {
  name: MovieName;
  landing: Landing;
  small?: boolean;
}) {
  const { title, seconds, still, captions, draw } = movieFor(name, landing);
  const cover = name === 'tour' ? landing.images.tour : undefined;
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [voice, setVoice] = useState(false);
  const canSpeak = 'speechSynthesis' in window;
  const started = playing || now > 0;
  const caption = captions.findLast(([from]) => now >= from)?.[1] ?? '';

  useEffect(() => {
    if (!playing) return;
    const stop = () => setPlaying(false);
    stopOther?.();
    stopOther = stop;
    let frame = 0;
    let last = 0;
    const step = (at: number) => {
      // Al volver de otra pestaña no salta de golpe
      const passed = last === 0 ? 0 : Math.min(0.1, (at - last) / 1000);
      last = at;
      setNow((value) => Math.min(seconds, value + passed));
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      if (stopOther === stop) stopOther = null;
    };
  }, [playing, seconds]);
  const ended = now >= seconds;
  if (ended && playing) setPlaying(false);

  const speaking = canSpeak && voice && playing;
  const spoken = useRef(false);
  useEffect(() => {
    if (speaking) say(caption);
    else if (spoken.current) speechSynthesis.cancel();
    spoken.current = speaking;
  }, [speaking, caption]);
  useEffect(
    () => () => {
      if (spoken.current) speechSynthesis.cancel();
    },
    [],
  );

  const toggle = () => {
    if (ended) setNow(0);
    setPlaying(!playing);
  };
  return (
    <div className="bg-site-deep relative w-full overflow-hidden rounded-2xl text-left text-white">
      <div className="relative">
        {!started && cover ? (
          <img
            src={cover.url}
            alt={cover.alt}
            style={{ objectPosition: `${String(cover.x)}% ${String(cover.y)}%` }}
            className="block aspect-2/1 w-full object-cover"
          />
        ) : (
          draw(started ? now : still)
        )}
        {!playing && (
          <button
            type="button"
            aria-label={`${t.play}: ${title}`}
            onClick={toggle}
            className={`bg-site-amber text-site-deep absolute top-1/2 left-1/2 grid size-14 -translate-1/2 place-items-center rounded-full motion-safe:hover:scale-107 ${small ? '' : '@[560px]:size-18.5'}`}
          >
            <Play aria-hidden="true" className="ml-1 size-7 fill-current @[560px]:size-8.5" />
          </button>
        )}
      </div>
      <p
        className={`grid min-h-17 place-items-center px-4.5 pt-2.5 pb-0.5 text-center leading-snug ${small ? 'text-[0.94rem]' : 'text-[1.07rem] @[560px]:text-[1.19rem]'}`}
      >
        {started ? caption : title}
      </p>
      <div className="flex items-center gap-2.5 px-3 pb-3 @[560px]:gap-3 @[560px]:px-4">
        <button
          type="button"
          aria-label={playing ? t.pause : t.play}
          onClick={toggle}
          className={ROUND}
        >
          {playing ? (
            <Pause aria-hidden="true" className="size-4.5 fill-current" />
          ) : (
            <Play aria-hidden="true" className="ml-0.5 size-4.5 fill-current" />
          )}
        </button>
        <input
          type="range"
          min={0}
          max={seconds}
          step={0.1}
          value={now}
          aria-label={t.progress}
          aria-valuetext={t.time(Math.floor(now), seconds)}
          onChange={(event) => {
            setPlaying(false);
            setNow(Number(event.target.value));
          }}
          className="accent-site-amber h-11 min-w-0 flex-1"
        />
        <span className="text-[0.94rem] whitespace-nowrap tabular-nums">
          {t.time(Math.floor(now), seconds)}
        </span>
        {canSpeak && (
          <button
            type="button"
            aria-pressed={voice}
            onClick={() => setVoice(!voice)}
            className="min-h-11 rounded-full bg-white/13 px-3.5 text-[0.94rem] whitespace-nowrap hover:bg-white/20"
          >
            {voice ? t.quiet : t.voice}
          </button>
        )}
      </div>
    </div>
  );
}
