import { type RefObject, useEffect, useRef, useState } from 'react';

interface Detector {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
}
type DetectorClass = new (options: { formats: string[] }) => Detector;

/** No todos los navegadores leen códigos. En los demás sirve la cámara del equipo, que abre el enlace del código. */
const detector = (): Detector | null => {
  const found = (window as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  return found && 'mediaDevices' in navigator ? new found({ formats: ['qr_code'] }) : null;
};

/** Qué hacer después de leer uno: dejar de mirar, o aceptar el mismo otra vez. Sin decir nada, se sigue con el siguiente. */
export type AfterRead = 'stop' | 'again' | undefined;

/**
 * La cámara del equipo, mirando si aparece un código. La imagen no se guarda ni sale del equipo.
 * `hold`: cuánto tiene que dejar de verse un código para leerlo otra vez; la cámara parpadea aunque nadie lo mueva.
 */
export function useCodeReader({
  onRead,
  onBlocked,
  back = false,
  hold = 0,
}: {
  /** `alive`: falso si la pantalla se cerró mientras se esperaba una respuesta. */
  onRead: (text: string, alive: () => boolean) => Promise<AfterRead> | AfterRead;
  onBlocked: () => void;
  /** La cámara de atrás del teléfono. */
  back?: boolean;
  hold?: number;
}): { video: RefObject<HTMLVideoElement | null>; reads: boolean } {
  const video = useRef<HTMLVideoElement>(null);
  const [reader] = useState(detector);
  const latest = useRef({ onRead, onBlocked });
  useEffect(() => {
    latest.current = { onRead, onBlocked };
  }, [onRead, onBlocked]);

  useEffect(() => {
    if (reader === null) return;
    let stream: MediaStream | null = null;
    let timer = 0;
    let over = false;
    // El mismo código frente a la cámara no se prueba dos veces seguidas
    let last = '';
    let seen = 0;
    const look = async () => {
      if (over) return;
      const read = video.current
        ? await reader.detect(video.current).then(
            (codes) => codes[0]?.rawValue ?? '',
            () => '',
          )
        : '';
      if (over) return;
      if (read === '') {
        if (Date.now() - seen >= hold) last = '';
      } else {
        const fresh = read !== last;
        last = read;
        seen = Date.now();
        if (fresh) {
          const next = await latest.current.onRead(read, () => !over);
          if (next === 'stop') return;
          seen = Date.now();
          if (next === 'again') {
            // Un momento antes de insistir: si el servidor no contesta, no se le pregunta sin parar
            last = '';
            timer = window.setTimeout(() => void look(), 2000);
            return;
          }
        }
      }
      timer = window.setTimeout(() => void look(), 300);
    };
    navigator.mediaDevices
      .getUserMedia({ video: back ? { facingMode: 'environment' } : true, audio: false })
      .then(
        (found) => {
          if (over) return found.getTracks().forEach((track) => track.stop());
          stream = found;
          if (video.current) video.current.srcObject = found;
          void look();
        },
        () => {
          if (!over) latest.current.onBlocked();
        },
      );
    return () => {
      over = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [reader, back, hold]);

  return { video, reads: reader !== null };
}
