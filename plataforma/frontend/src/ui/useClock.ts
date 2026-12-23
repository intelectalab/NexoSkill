import { useCallback, useEffect, useRef, useState } from 'react';

/** «4:05», o «1:04:05» si pasa de una hora. */
export const clock = (seconds: number) => {
  const two = (n: number) => String(n).padStart(2, '0');
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return h > 0 ? `${String(h)}:${two(m)}:${two(s)}` : `${String(m)}:${two(s)}`;
};

/** El reloj lo lleva el servidor; aquí solo se cuenta lo que dijo que quedaba, y se corrige cada vez que responde. */
export function useCountdown(initial: number | null) {
  const end = useRef(0);
  const [left, setLeft] = useState(initial);
  const sync = useCallback((seconds: number | null) => {
    if (seconds !== null) end.current = Date.now() + seconds * 1000;
  }, []);
  useEffect(() => {
    if (initial === null) return;
    sync(initial);
    const timer = setInterval(
      () => setLeft(Math.max(0, Math.ceil((end.current - Date.now()) / 1000))),
      500,
    );
    return () => clearInterval(timer);
  }, [initial, sync]);
  return [left, sync] as const;
}
