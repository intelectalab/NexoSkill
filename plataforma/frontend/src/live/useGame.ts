import { useCallback, useEffect, useRef, useState } from 'react';

import { type ApiError, asApiError } from '../http';
import type { Game } from './api';
import { listen } from './socket';

/** Con el canal en vivo solo se pregunta por si se perdió un aviso; sin él, cada par de segundos. */
const CALM = 10_000;
const ALONE = 2500;
const COUNTING = 2000;

/**
 * La partida al día. Manda lo que dice el servidor: aquí solo se decide cuándo volver a preguntar.
 *
 * @param counts la pantalla del docente va contando quién entra y quién responde: pregunta seguido aunque haya canal
 */
export function useGame<T extends Game>(
  id: string,
  load: (signal: AbortSignal) => Promise<T>,
  { counts = false, first }: { counts?: boolean; first?: () => Promise<T> } = {},
) {
  const [game, setGame] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [connected, setConnected] = useState(false);
  /** Cuánto se adelanta el reloj del servidor al de este equipo. */
  const [ahead, setAhead] = useState(0);
  const best = useRef(Infinity);
  const known = useRef<T | null>(null);
  const loads = useRef({ load, first });
  const [round, setRound] = useState(0);
  useEffect(() => {
    loads.current = { load, first };
  });

  const take = useCallback((next: T, asked: number) => {
    // Una respuesta que se demoró no devuelve la pantalla a la pregunta anterior
    if (known.current && next.version < known.current.version) return;
    const trip = Date.now() - asked;
    // La medida más rápida es la que menos se equivoca
    if (trip <= best.current) {
      best.current = trip;
      setAhead(next.now + trip / 2 - Date.now());
    }
    known.current = next;
    setGame(next);
    setError(null);
  }, []);

  const refresh = useCallback(() => setRound((n) => n + 1), []);
  /** Hace algo que devuelve la partida cambiada. */
  const act = useCallback(
    async (work: () => Promise<T>) => {
      const asked = Date.now();
      take(await work(), asked);
      setRound((n) => n + 1);
    },
    [take],
  );

  const joined = useRef(false);
  const often = counts || !connected;
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const again = () => {
      const now = known.current;
      if (controller.signal.aborted || now?.phase === 'FINISHED') return;
      let wait = counts ? COUNTING : often ? ALONE : CALM;
      if (now?.phase === 'QUESTION' && now.closes !== null) {
        // Al acabarse el tiempo, cada teléfono en un momento distinto: cien a la vez harían cola
        const left = now.closes - now.now + 100 + Math.random() * 400;
        wait = Math.min(wait, Math.max(left, 300));
      }
      timer = setTimeout(() => void ask(), wait);
    };
    const ask = async () => {
      const asked = Date.now();
      try {
        const { first: enter, load: look } = loads.current;
        const next = await (enter && !joined.current ? enter() : look(controller.signal));
        joined.current = true;
        if (controller.signal.aborted) return;
        take(next, asked);
      } catch (e) {
        if (controller.signal.aborted) return;
        const problem = asApiError(e);
        setError(problem);
        // Ya no es suya, o no existe: no tiene caso insistir
        if ([401, 403, 404].includes(problem.status)) return;
      }
      again();
    };
    void ask();
    const seen = () => {
      if (!document.hidden) setRound((n) => n + 1);
    };
    document.addEventListener('visibilitychange', seen);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [id, round, often, counts, take]);

  const { key = null, channel = null } = game?.live ?? {};
  useEffect(() => {
    if (key === null || channel === null) return;
    const stop = listen({ key, channel }, id, refresh, setConnected);
    return () => {
      stop();
      setConnected(false);
    };
  }, [id, key, channel, refresh]);

  return { game, error, ahead, act, refresh };
}
