import type { Level } from '../../theme/palette';
import { adult } from './adult';
import { kids } from './kids';
import { young } from './young';

type Phrase = (topic: string) => string;

/** Cómo se le habla a cada público. Un archivo por público, para corregirlo sin tocar las pantallas. */
export interface Tone {
  /** Al acertar a la primera. Al menos doce, para que no se repitan en una sesión. */
  right: Phrase[];
  /** Al cerrar una pregunta sin acertarla. */
  wrong: Phrase[];
  start: (topic: string, n: number) => string;
  /** Tras dos errores seguidos, si hay un nivel más directo. Sin decir que baja. */
  easier: string;
  /** Lo mismo, cuando no lo hay. */
  reread: string;
  harder: string;
}

export const tones: Record<Level, Tone> = {
  KINDER: kids,
  PRIMARY: kids,
  SCHOOL: young,
  ACADEMY: young,
  HIGHER: adult,
  CENTER: adult,
  COMPANY: adult,
};

/** El aspecto que se está viendo dice a quién se le habla: también dentro de un curso con otro nivel. */
export const levelShown = (): Level =>
  (document.documentElement.dataset.level as Level | undefined) ?? 'SCHOOL';

/** Una distinta en cada pregunta de la sesión; en otra sesión, empieza por otra. */
export function phraseFor(phrases: Phrase[], session: string, at: number, topic: string): string {
  const from = [...session].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7);
  return phrases[(from + at) % phrases.length]?.(topic) ?? '';
}
