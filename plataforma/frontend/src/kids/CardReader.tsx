import { useEffect, useRef, useState } from 'react';

import { asApiError } from '../http';
import type { Me } from '../institution/api';
import { kids } from './api';
import { say } from './say';
import { texts } from './texts';

const t = texts.faces.card;

interface Detector {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
}
type DetectorClass = new (options: { formats: string[] }) => Detector;

/** No todos los navegadores leen códigos. En los demás sirve la cámara del equipo, que abre el enlace de la tarjeta. */
const detector = (): Detector | null => {
  const found = (window as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  return found && 'mediaDevices' in navigator ? new found({ formats: ['qr_code'] }) : null;
};

/** El secreto de una tarjeta, o null si el código es de otra cosa. No se abre ninguna dirección leída. */
export const cardIn = (read: string): string | null =>
  /\/aula#tarjeta-([\w-]+)$/.exec(read)?.[1] ?? null;

/** «Muestra tu tarjeta»: la imagen de la cámara no se guarda ni sale del equipo. */
export function CardReader({ onEnter }: { onEnter: (me: Me) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [reader] = useState(detector);
  const [problem, setProblem] = useState<string | null>(null);
  const enter = useRef(onEnter);
  useEffect(() => {
    enter.current = onEnter;
  }, [onEnter]);

  useEffect(() => {
    if (reader === null) return;
    let stream: MediaStream | null = null;
    let timer = 0;
    let over = false;
    // La misma tarjeta frente a la cámara no se prueba dos veces seguidas
    let last = '';
    const warn = (message: string) => {
      setProblem(message);
      say(message);
    };
    const look = async () => {
      if (over) return;
      const read = video.current
        ? await reader.detect(video.current).then(
            (codes) => codes[0]?.rawValue ?? '',
            () => '',
          )
        : '';
      if (over) return;
      if (read === '') last = '';
      else if (read !== last) {
        last = read;
        const card = cardIn(read);
        if (card === null) warn(t.other);
        else
          try {
            const me = await kids.withCard(card);
            if (!over) return enter.current(me);
          } catch (e) {
            if (!over) warn(asApiError(e).message);
          }
      }
      timer = window.setTimeout(() => void look(), 300);
    };
    navigator.mediaDevices.getUserMedia({ video: true, audio: false }).then(
      (found) => {
        if (over) return found.getTracks().forEach((track) => track.stop());
        stream = found;
        if (video.current) video.current.srcObject = found;
        void look();
      },
      () => {
        if (!over) warn(t.blocked);
      },
    );
    return () => {
      over = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [reader]);

  return (
    <div className="relative grid justify-items-center gap-4">
      {reader && (
        <video
          ref={video}
          autoPlay
          muted
          playsInline
          aria-label={t.camera}
          className="bg-kid-ink aspect-square w-[min(300px,80vw)] rounded-[30px] border-8 border-white object-cover"
        />
      )}
      <p className="max-w-[460px] rounded-3xl bg-white/90 px-5 py-3 text-[21px] font-semibold">
        {reader ? t.ask : t.byHand}
      </p>
      {problem && (
        <p role="alert" className="rounded-3xl bg-white px-5 py-3 text-[21px] font-bold">
          {problem}
        </p>
      )}
    </div>
  );
}
