import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react';

import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { areaOf, between, HEIGHT, WIDTH } from './crop';
import { texts } from './texts';

const t = texts.images.crop;

/** Elegir qué parte de una foto se ve. Se arrastra, se mueve con las flechas y se acerca. */
export function Cropper({
  photo,
  busy = false,
  onDone,
  onBack,
}: {
  photo: Blob;
  busy?: boolean;
  onDone: (file: File) => void;
  onBack: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [at, setAt] = useState({ x: 0.5, y: 0.5 });
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);

  useEffect(() => {
    let gone = false;
    createImageBitmap(photo, { imageOrientation: 'from-image' }).then(
      (next) => {
        if (gone) next.close();
        else setBitmap(next);
      },
      () => {
        if (!gone) setFailed(true);
      },
    );
    return () => {
      gone = true;
    };
  }, [photo]);

  useEffect(() => {
    const pen = canvas.current?.getContext('2d');
    if (!pen || !bitmap) return;
    const { left, top, width, height } = areaOf(bitmap.width, bitmap.height, zoom, at.x, at.y);
    // Debajo de un PNG transparente va blanco
    pen.fillStyle = 'white';
    pen.fillRect(0, 0, WIDTH, HEIGHT);
    pen.drawImage(bitmap, left, top, width, height, 0, 0, WIDTH, HEIGHT);
  }, [bitmap, zoom, at]);

  const moveTo = (x: number, y: number) => setAt({ x: between(x, 0, 1), y: between(y, 0, 1) });
  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { px: e.clientX, py: e.clientY, ...at };
  };
  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drag.current || !bitmap) return;
    const seen = areaOf(bitmap.width, bitmap.height, zoom, 0, 0);
    const perPixel = seen.width / e.currentTarget.clientWidth;
    const extraX = bitmap.width - seen.width;
    const extraY = bitmap.height - seen.height;
    moveTo(
      extraX > 0 ? drag.current.x - ((e.clientX - drag.current.px) * perPixel) / extraX : 0.5,
      extraY > 0 ? drag.current.y - ((e.clientY - drag.current.py) * perPixel) / extraY : 0.5,
    );
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = {
      ArrowLeft: [-0.05, 0],
      ArrowRight: [0.05, 0],
      ArrowUp: [0, -0.05],
      ArrowDown: [0, 0.05],
    }[e.key];
    if (!step) return;
    e.preventDefault();
    moveTo(at.x + (step[0] ?? 0), at.y + (step[1] ?? 0));
  };

  return (
    <div className="grid gap-4">
      {failed ? (
        <Notice>{t.failed}</Notice>
      ) : (
        <>
          <p className="text-muted">{t.hint}</p>
          <canvas
            ref={canvas}
            width={WIDTH}
            height={HEIGHT}
            role="application"
            aria-label={t.label}
            tabIndex={0}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={() => {
              drag.current = null;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
            onKeyDown={onKeyDown}
            className="border-line bg-soft aspect-video w-full cursor-move touch-none rounded-xl border"
          />
          <label className="grid gap-1 font-semibold">
            {t.zoom}
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="accent-brand min-h-11"
            />
          </label>
        </>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          disabled={busy || !bitmap}
          onClick={() =>
            canvas.current?.toBlob(
              (blob) => blob && onDone(new File([blob], 'portada.jpg', { type: 'image/jpeg' })),
              'image/jpeg',
              0.9,
            )
          }
        >
          {t.use}
        </Button>
        <Button look="plain" onClick={onBack}>
          {texts.images.back}
        </Button>
      </div>
    </div>
  );
}
