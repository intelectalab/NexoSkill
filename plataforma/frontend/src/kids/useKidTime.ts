import { useEffect, useRef, useState } from 'react';

import { currentPath, usePath } from '../router';
import { games, type PlayTime } from './games/api';

const BEAT = 30_000;
const IDLE = 10 * 60_000;

/**
 * Avisa al servidor cada medio minuto, solo con la pantalla a la vista, y dice si ya es hora de descansar.
 * Lo que está jugando en ese momento lo termina: descansa al cambiar de pantalla.
 */
export function useKidTime(): PlayTime | null {
  const [time, setTime] = useState<PlayTime | null>(null);
  const [finishing, setFinishing] = useState<string | null>(null);
  const path = usePath();
  useEffect(() => {
    const beat = () => {
      if (document.hidden) return;
      games.beat().then(
        (now) => {
          setTime(now);
          // Un juego o una actividad ya empezada: /jugar/num/1, /cursos/x/y
          if (now.over && currentPath().split('/').length > 3)
            setFinishing((at) => at ?? currentPath());
        },
        // Sin Internet un momento: se sigue jugando
        () => undefined,
      );
    };
    beat();
    const timer = setInterval(beat, BEAT);
    return () => clearInterval(timer);
  }, []);
  return time?.over && finishing !== path ? time : null;
}

/** En la tablet del aula, a los diez minutos sin tocar vuelve a «¿Quién eres?». */
export function useIdle(active: boolean, onIdle: () => void): void {
  const leave = useRef(onIdle);
  useEffect(() => {
    leave.current = onIdle;
  }, [onIdle]);
  useEffect(() => {
    if (!active) return;
    let timer = setTimeout(() => leave.current(), IDLE);
    const touched = () => {
      clearTimeout(timer);
      timer = setTimeout(() => leave.current(), IDLE);
    };
    window.addEventListener('pointerdown', touched);
    window.addEventListener('keydown', touched);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', touched);
      window.removeEventListener('keydown', touched);
    };
  }, [active]);
}
