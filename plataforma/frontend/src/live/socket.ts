import { live } from './api';

/** Lo que manda el servicio de tiempo real. `data` viene como texto. */
interface Message {
  event: string;
  data?: unknown;
}

const WAITS = [1000, 3000, 8000, 20_000];

const read = (raw: unknown): Record<string, unknown> => {
  try {
    const value: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

const address = (key: string) =>
  `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/tiempo-real/app/${encodeURIComponent(key)}?protocol=7&client=nexoskill&version=1`;

/**
 * Escucha el canal privado de una partida y vuelve a entrar si se corta. Solo avisa que algo cambió: qué cambió se le
 * pregunta al servidor. Si no se puede conectar, no pasa nada: la pantalla sigue preguntando sola.
 */
export function listen(
  { key, channel }: { key: string; channel: string },
  game: string,
  onMoved: () => void,
  onState: (connected: boolean) => void,
): () => void {
  let socket: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let tries = 0;
  let stopped = false;

  const open = () => {
    if (stopped || typeof WebSocket === 'undefined') return;
    const mine = new WebSocket(address(key));
    socket = mine;
    const send = (event: string, data: object) => {
      if (mine.readyState === 1) mine.send(JSON.stringify({ event, data }));
    };
    mine.onmessage = ({ data: raw }) => {
      const { event, data } = read(raw) as unknown as Message;
      if (event === 'pusher:connection_established') {
        const id = read(data).socket_id;
        if (typeof id !== 'string') return;
        live.permit(game, id).then(
          (auth) => send('pusher:subscribe', { channel, auth }),
          () => mine.close(),
        );
      } else if (event === 'pusher_internal:subscription_succeeded') {
        tries = 0;
        onState(true);
        // Lo que cambió mientras no se escuchaba
        onMoved();
      } else if (event === 'pusher:ping') send('pusher:pong', {});
      else if (event === 'moved') onMoved();
    };
    mine.onclose = () => {
      if (stopped || socket !== mine) return;
      onState(false);
      timer = setTimeout(open, WAITS[Math.min(tries, WAITS.length - 1)]);
      tries += 1;
    };
  };
  open();

  return () => {
    stopped = true;
    clearTimeout(timer);
    socket?.close();
  };
}
