import { Volume2, VolumeX } from 'lucide-react';
import { useSyncExternalStore } from 'react';

import { sounds } from '../ui/sound';
import { texts } from './texts';

const t = texts.sound;

/** Quien responde lo apaga en su equipo, para todas las actividades. No cambia lo que decidió su docente. */
const KEEP = 'sonido-de-actividades';
const listeners = new Set<() => void>();
let muted = (() => {
  try {
    return localStorage.getItem(KEEP) === 'no';
  } catch {
    return false;
  }
})();

export function setMuted(next: boolean) {
  muted = next;
  try {
    localStorage.setItem(KEEP, next ? 'no' : 'si');
  } catch {
    // Sin memoria en el navegador vale hasta que cierre la página
  }
  listeners.forEach((tell) => tell());
}
const listen = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};

/** Suena si lo dejaron los dos: el docente en la pregunta y quien responde en su equipo. */
export function ring(sound: keyof typeof sounds, silent: boolean | undefined) {
  if (!silent && !muted) sounds[sound]();
}

/** El interruptor de quien responde. */
export function SoundSwitch() {
  const off = useSyncExternalStore(listen, () => muted);
  const Icon = off ? VolumeX : Volume2;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={!off}
      onClick={() => setMuted(!off)}
      className="border-line bg-surface hover:bg-soft ml-auto inline-flex min-h-11 items-center gap-2 rounded-full border px-4 font-semibold"
    >
      <Icon aria-hidden="true" className="size-5" /> {off ? t.off : t.on}
    </button>
  );
}
