import { Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import type { VideoSource } from './api';
import { type Control, mount } from './players';
import { texts } from './texts';

const t = texts.video;

/** El video, sin nada encima. No carga ni reproduce hasta que la persona lo pide. */
export function VideoFrame({
  source,
  title,
  captions = null,
  start = null,
  onReady,
  onTime,
  onEnd,
  onControl,
}: {
  source: VideoSource;
  title: string;
  /** Subtítulos en WebVTT, solo para un archivo de video. */
  captions?: string | null;
  /** Lo que dice el botón, si no empieza desde cero. */
  start?: string | null;
  onReady?: (duration: number) => void;
  onTime: (second: number) => void;
  onEnd?: () => void;
  /** Con qué detenerlo o moverlo. Llega antes que `onReady`. */
  onControl: (control: Control) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [control, setControl] = useState<Control | null>(null);
  const [state, setState] = useState<'cover' | 'loading' | 'ready' | 'failed'>('cover');

  // El reproductor vive más que un render: siempre avisa a la función más nueva
  const events = useRef({ onReady, onTime, onEnd, onControl });
  useEffect(() => {
    events.current = { onReady, onTime, onEnd, onControl };
  });
  useEffect(() => () => control?.destroy(), [control]);

  const open = async () => {
    if (!host.current) return;
    setState('loading');
    let length: number | null = null;
    let made: Control | null = null;
    // Al tocar «Ver el video» empieza: es la persona quien lo pidió
    const begin = () => {
      if (length === null || made === null) return;
      setState('ready');
      events.current.onControl(made);
      events.current.onReady?.(length);
      made.play();
    };
    try {
      made = await mount(
        host.current,
        source,
        title,
        {
          onReady: (duration) => {
            length = duration;
            begin();
          },
          onTime: (second) => events.current.onTime(second),
          onEnd: () => events.current.onEnd?.(),
          onError: () => setState('failed'),
        },
        captions,
      );
      setControl(made);
      begin();
    } catch {
      setState('failed');
    }
  };

  return (
    <div className="grid gap-3">
      <div className="bg-side relative aspect-video max-h-[70dvh] w-full overflow-hidden rounded-2xl">
        <div ref={host} className="size-full [&_iframe]:size-full [&>div]:size-full" />
        {(state === 'cover' || state === 'failed') && (
          <div className="absolute inset-0 grid place-content-center gap-3 p-4 text-center">
            <Button className="mx-auto" onClick={() => void open()}>
              <Play aria-hidden="true" className="-ml-1 inline size-5" />{' '}
              {state === 'failed' ? t.retry : (start ?? t.watch)}
            </Button>
          </div>
        )}
      </div>
      {state === 'cover' && !source.own && (
        <p className="text-muted">{t.site(t.sites[source.provider])}</p>
      )}
      {state === 'loading' && <p role="status">{t.loading}</p>}
      {state === 'failed' && <Notice>{t.failed}</Notice>}
    </div>
  );
}
