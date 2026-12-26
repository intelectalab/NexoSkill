import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { SiteImage } from '../api';
import { texts } from '../texts';
import { captionAt, COVER, SECONDS, TourFrame, type TourOptions } from './scenes';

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

/** El recorrido animado: se dibuja en la página, con subtítulos y, si se pide, con la voz del navegador. */
export function Tour({ cover, ...options }: TourOptions & { cover?: SiteImage | undefined }) {
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [voice, setVoice] = useState(false);
  const canSpeak = 'speechSynthesis' in window;
  const started = playing || now > 0;
  const caption = captionAt(now, options.topics);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = 0;
    const step = (at: number) => {
      // Al volver de otra pestaña no salta de golpe
      const passed = last === 0 ? 0 : Math.min(0.1, (at - last) / 1000);
      last = at;
      setNow((value) => Math.min(SECONDS, value + passed));
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  const ended = now >= SECONDS;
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
          <TourFrame t={started ? now : COVER} {...options} />
        )}
        {!playing && (
          <button
            type="button"
            aria-label={`${t.play}: ${t.title(SECONDS)}`}
            onClick={toggle}
            className="bg-site-amber text-site-deep absolute top-1/2 left-1/2 grid size-14 -translate-1/2 place-items-center rounded-full motion-safe:hover:scale-107 @[560px]:size-18.5"
          >
            <Play aria-hidden="true" className="ml-1 size-7 fill-current @[560px]:size-8.5" />
          </button>
        )}
      </div>
      <p className="grid min-h-17 place-items-center px-4.5 pt-2.5 pb-0.5 text-center text-[1.07rem] leading-snug @[560px]:text-[1.19rem]">
        {started ? caption : t.title(SECONDS)}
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
          max={SECONDS}
          step={0.1}
          value={now}
          aria-label={t.progress}
          aria-valuetext={t.time(Math.floor(now), SECONDS)}
          onChange={(event) => {
            setPlaying(false);
            setNow(Number(event.target.value));
          }}
          className="accent-site-amber h-11 min-w-0 flex-1"
        />
        <span className="text-[0.94rem] whitespace-nowrap tabular-nums">
          {t.time(Math.floor(now), SECONDS)}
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
