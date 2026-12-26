import { request } from '../../http';
import type { WorldId } from './worlds';

export interface GameTask {
  world: WorldId;
  stop: number;
  due_on: string;
  done: boolean;
}
/** Lo que jugó hoy, en minutos, y el máximo que puso su familia. */
export interface PlayTime {
  limit: number;
  minutes: number;
  over: boolean;
}
/** Lo que el niño lleva ganado. Lo cuenta el servidor. */
export interface Progress {
  age_group: number;
  room: string | null;
  results: { world: WorldId; stop: number; stars: number }[];
  stickers: string[];
  today: GameTask[];
}
export interface Won {
  stars: number;
  /** Solo la primera vez que termina ese juego. */
  sticker: string | null;
  progress: Progress;
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const games = {
  progress: (signal: AbortSignal) =>
    request<Data<Progress>>('GET', '/learn/games', { signal }).then(data),
  /** La pantalla sigue abierta. El tiempo lo cuenta el servidor. */
  beat: () => request<Data<PlayTime>>('POST', '/learn/games/time').then(data),
  finish: (world: WorldId, stop: number, slips: number) =>
    request<Data<Won>>('POST', '/learn/games', { body: { world, stop, slips } }).then(data),
};

export const starsAt = (progress: Progress, world: WorldId, stop: number) =>
  progress.results.find((r) => r.world === world && r.stop === stop)?.stars ?? 0;
