import { useEffect, useRef, useState } from 'react';

import { type ExamEvent, quiz } from './api';

/** Menos que esto no es salir: un aviso del sistema, o recargar la página. */
const BLINK = 1000;

/**
 * Anota cuándo sale de la ventana y cuándo se queda sin conexión. Lo que no se pudo avisar en su momento se avisa al
 * volver, diciendo hace cuánto fue.
 */
export function useWatch(attempt: string, on: boolean, first: number, onOver: () => void) {
  const [exits, setExits] = useState(first);
  const [offline, setOffline] = useState(() => !navigator.onLine);
  const over = useRef(onOver);
  useEffect(() => {
    over.current = onOver;
  });
  useEffect(() => {
    if (!on) return;
    const waiting: { kind: ExamEvent['kind']; at: number }[] = [];
    let sending = false;
    let left: number | null = null;
    let told = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const send = async () => {
      if (sending) return;
      sending = true;
      try {
        for (let next = waiting[0]; next !== undefined; next = waiting[0]) {
          const ago = Math.round((Date.now() - next.at) / 1000);
          const said = await quiz.note(attempt, next.kind, Math.min(ago, 86400));
          waiting.shift();
          setExits(said.exits);
          if (said.finished) over.current();
        }
      } catch {
        // Sin conexión: queda en la lista hasta el próximo aviso
      }
      sending = false;
    };
    const note = (kind: ExamEvent['kind'], at = Date.now()) => {
      waiting.push({ kind, at });
      void send();
    };
    const leave = () => {
      if (told || left === null) return;
      told = true;
      note('LEFT', left);
    };
    const look = () => {
      clearTimeout(timer);
      if (document.visibilityState === 'hidden') {
        left = Date.now();
        told = false;
        timer = setTimeout(leave, BLINK);
        return;
      }
      // Un celular detiene el reloj de una página que no se ve
      if (left !== null && Date.now() - left >= BLINK) leave();
      if (told) note('BACK');
      left = null;
      told = false;
    };
    const cut = () => {
      setOffline(true);
      waiting.push({ kind: 'OFFLINE', at: Date.now() });
    };
    const back = () => {
      setOffline(false);
      note('ONLINE');
    };
    document.addEventListener('visibilitychange', look);
    window.addEventListener('offline', cut);
    window.addEventListener('online', back);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('offline', cut);
      window.removeEventListener('online', back);
    };
  }, [attempt, on]);
  return { exits, offline };
}
