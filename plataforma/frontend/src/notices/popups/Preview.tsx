import { Menu } from 'lucide-react';
import { useState } from 'react';

import type { PopupInput } from './api';
import { Stage } from './Stage';
import { texts } from './texts';

const t = texts.preview;
type Device = keyof typeof t.devices;
const screens: Record<Device, [width: number, height: number]> = {
  wide: [1024, 640],
  narrow: [360, 640],
};
/** El encabezado de verdad mide 60 px y nunca queda tapado. */
const HEADER = 60;

/** Achica la pantalla de muestra a lo que haya de ancho, sin agrandarla. */
const fit = (screen: HTMLDivElement | null) => {
  const box = screen?.parentElement;
  if (!screen || !box) return;
  const set = () => {
    const scale = Math.min(1, box.clientWidth / (screen.offsetWidth || 1));
    screen.style.transform = `scale(${String(scale)})`;
    box.style.height = `${String(screen.offsetHeight * scale)}px`;
  };
  set();
  const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(set);
  watch?.observe(box);
  return () => watch?.disconnect();
};

/** El aviso en una pantalla de mentira, en su sitio y a su tamaño, mientras se escribe. */
export function Preview({ draft }: { draft: PopupInput }) {
  const [device, setDevice] = useState<Device>('wide');
  const [width, height] = screens[device];
  const popup = {
    ...draft,
    id: 'muestra',
    title: draft.title.trim() || t.sampleTitle,
    goes_text: draft.goes_text?.trim() || (draft.goes_to ? texts.form.goesUsual : null),
  };
  return (
    <section
      aria-label={t.title}
      className="grid content-start gap-3 lg:sticky lg:top-0 lg:self-start"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl font-bold">{t.title}</h3>
        <div role="group" aria-label={t.title} className="flex gap-2">
          {(Object.keys(t.devices) as Device[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={device === key}
              onClick={() => setDevice(key)}
              className="bg-soft aria-pressed:bg-hero aria-pressed:text-hero-ink rounded-button min-h-11 px-4 font-semibold"
            >
              {t.devices[key]}
            </button>
          ))}
        </div>
      </div>
      <div className="flex justify-center overflow-hidden">
        <div className="w-full min-w-0" style={device === 'narrow' ? { maxWidth: width } : {}}>
          <div
            key={device}
            ref={fit}
            role="img"
            aria-label={t.label(t.devices[device])}
            className="border-line bg-page relative origin-top-left overflow-hidden rounded-2xl border-2"
            style={{ width, height }}
          >
            <div inert aria-hidden="true">
              <div
                className="border-line bg-surface flex items-center gap-3 border-b px-4"
                style={{ height: HEADER }}
              >
                <Menu className="size-6" />
                <span className="bg-soft h-4 w-32 rounded-full" />
              </div>
              <div className="grid gap-4 p-6">
                {['w-1/2', 'w-full', 'w-full', 'w-3/4', 'w-full', 'w-2/3'].map((size, i) => (
                  <span key={i} className={`bg-soft h-8 rounded-lg ${size}`} />
                ))}
              </div>
              {draft.backdrop && <div className="absolute inset-0 bg-black/60" />}
              <Stage
                popups={[popup]}
                sample
                onClose={() => undefined}
                height={`${String(height - HEADER)}px`}
                className="absolute inset-x-0 bottom-0"
                style={{ top: HEADER }}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
