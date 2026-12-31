import { CircleCheck, CircleDashed, CircleX } from 'lucide-react';
import { useEffect, useState } from 'react';

import { texts } from './texts';

const looks = {
  CORRECT: { Icon: CircleCheck, back: 'bg-world-4' },
  PARTIAL: { Icon: CircleDashed, back: 'bg-world-3' },
  WRONG: { Icon: CircleX, back: 'bg-world-1' },
};
const LASTS = 1800;

/**
 * Cómo le fue, a pantalla completa. Se va solo, o antes con un toque o una tecla. Lo mismo queda escrito debajo, y es
 * lo que lee un lector de pantalla.
 */
export function Verdict({ state }: { state: string }) {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const leave = () => setGone(true);
    const timer = setTimeout(leave, LASTS);
    window.addEventListener('keydown', leave);
    window.addEventListener('pointerdown', leave);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', leave);
      window.removeEventListener('pointerdown', leave);
    };
  }, []);
  // Lo que espera a su docente todavía no tiene veredicto
  if (gone || !(state in looks)) return null;
  const { Icon, back } = looks[state as keyof typeof looks];
  return (
    <div
      aria-hidden="true"
      data-testid="verdict"
      className={`text-label animate-verdict fixed inset-0 z-50 grid place-content-center justify-items-center gap-6 p-6 text-center ${back}`}
    >
      <Icon className="animate-verdict-mark size-32 sm:size-44" strokeWidth={2.5} />
      <p className="text-5xl font-bold sm:text-7xl">
        {texts.player.states[state as keyof typeof looks]}
      </p>
    </div>
  );
}
