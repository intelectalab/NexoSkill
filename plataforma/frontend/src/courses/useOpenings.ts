import { useEffect, useRef, useState } from 'react';

import { learn, type LearnCourse } from './api';

const OFTEN = 20_000;
const RARELY = 60_000;

const waiting = (course: LearnCourse | null) =>
  (course?.sections ?? []).filter((s) => s.module?.reason === 'MODULE');

/**
 * Mientras un módulo espera un pago, el curso se vuelve a mirar solo: al confirmarse, se abre sin recargar.
 * Devuelve el que se acaba de abrir.
 */
export function useOpenings(
  course: LearnCourse | null,
  onChange: (course: LearnCourse) => void,
): string | null {
  const [opened, setOpened] = useState<string | null>(null);
  const shut = waiting(course);
  const id = shut.length > 0 ? (course?.id ?? null) : null;
  const soon = shut.some((s) => s.module?.reason === 'MODULE' && s.module.review);
  const latest = useRef({ shut, onChange });
  useEffect(() => {
    latest.current = { shut, onChange };
  });
  useEffect(() => {
    if (id === null) return;
    const controller = new AbortController();
    const look = () => {
      if (document.visibilityState === 'hidden') return;
      learn.course(id, controller.signal).then(
        (next) => {
          if (controller.signal.aborted) return;
          const still = new Set(waiting(next).map((s) => s.id));
          const now = latest.current.shut.find((s) => !still.has(s.id));
          if (now) setOpened(now.title);
          latest.current.onChange(next);
        },
        // Sin conexión no se dice nada: se intenta en la próxima
        () => undefined,
      );
    };
    const timer = setInterval(look, soon ? OFTEN : RARELY);
    document.addEventListener('visibilitychange', look);
    window.addEventListener('focus', look);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('focus', look);
    };
  }, [id, soon]);
  return opened;
}
